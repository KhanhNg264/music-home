import asyncio
import sqlite3
from contextlib import asynccontextmanager, closing, suppress
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request
from fastapi import Path as ApiPath
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from mutagen import File, MutagenError
from mutagen.id3 import ID3, PictureType
from pydantic import BaseModel, Field, StringConstraints

if __package__:
    from .auth import initialize_auth, protect_requests, router as auth_router
    from .database import data_dir, database_path, open_database
    from .import_jobs import get_import, initialize_imports, run_import_worker, submit_import
    from .youtube_import import import_youtube, youtube_video_id
else:
    from auth import initialize_auth, protect_requests, router as auth_router
    from database import data_dir, database_path, open_database
    from import_jobs import get_import, initialize_imports, run_import_worker, submit_import
    from youtube_import import import_youtube, youtube_video_id

music_dir = data_dir / "music"
MAX_DATABASE_ID = 2**63 - 1
DatabaseId = Annotated[int, ApiPath(ge=1, le=MAX_DATABASE_ID)]


def upgrade_playlist_ids(db: sqlite3.Connection):
    # Keep IDs unique over time so retrying a delete cannot remove a newer playlist.
    # The startup connection has foreign keys disabled while replacing the parent table.
    with db:
        db.execute("BEGIN IMMEDIATE")
        definition = db.execute("SELECT sql FROM sqlite_schema WHERE name = 'playlists'").fetchone()[0]
        if "AUTOINCREMENT" in definition.upper():
            return

        db.execute("CREATE TABLE playlists_next (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)")
        db.execute("INSERT INTO playlists_next (id, name) SELECT id, name FROM playlists")
        db.execute("DROP TABLE playlists")
        db.execute("ALTER TABLE playlists_next RENAME TO playlists")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    music_dir.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as db:
        db.execute("PRAGMA foreign_keys = OFF")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS tracks (
                id INTEGER PRIMARY KEY,
                filename TEXT NOT NULL UNIQUE
            );
            CREATE TABLE IF NOT EXISTS playlists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS playlist_tracks (
                id INTEGER PRIMARY KEY,
                playlist_id INTEGER NOT NULL REFERENCES playlists (id),
                track_id INTEGER NOT NULL REFERENCES tracks (id),
                UNIQUE (playlist_id, track_id)
            );
            CREATE TABLE IF NOT EXISTS favorites (
                track_id INTEGER PRIMARY KEY REFERENCES tracks (id)
            );
        """)
        upgrade_playlist_ids(db)
        initialize_auth(db)
        initialize_imports(db)
    worker = asyncio.create_task(run_import_worker(convert_youtube_track))
    try:
        yield
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker


app = FastAPI(lifespan=lifespan)
app.middleware("http")(protect_requests)
app.include_router(auth_router)
app.mount("/audio", StaticFiles(directory=music_dir, check_dir=False), name="audio")


@app.exception_handler(RequestValidationError)
async def validate_request(request: Request, error: RequestValidationError):
    if request.url.path.startswith(("/api/auth/", "/api/admin/")):
        return JSONResponse({"detail": "Kiểm tra lại thông tin tài khoản."}, status_code=422)
    return await request_validation_exception_handler(request, error)


def register_tracks(paths: list[Path]) -> dict[str, int]:
    with open_database(write=True) as db:
        db.executemany(
            "INSERT INTO tracks (filename) VALUES (?) ON CONFLICT (filename) DO NOTHING",
            ((path.name,) for path in paths),
        )
        return {row["filename"]: row["id"] for row in db.execute("SELECT id, filename FROM tracks")}


def read_track(path: Path, track_id: int):
    try:
        audio = File(path, easy=True)
        tags = audio.tags if audio is not None and audio.tags else {}
    except (MutagenError, OSError):
        tags = {}

    return {
        "id": track_id,
        "title": (tags.get("title") or [path.stem])[0],
        "artist": (tags.get("artist") or ["Chưa rõ nghệ sĩ"])[0],
        "album": (tags.get("album") or ["Chưa rõ album"])[0],
        "url": f"/audio/{quote(path.name)}",
    }


@app.get("/api/tracks")
def list_tracks():
    paths = [
        path for path in sorted(music_dir.iterdir())
        if path.is_file() and path.suffix.lower() == ".mp3"
    ]
    track_ids = register_tracks(paths)
    return [read_track(path, track_ids[path.name]) for path in paths]


class YoutubeImport(BaseModel):
    url: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)]


def convert_youtube_track(video_id: str):
    path, already_exists = import_youtube(video_id, music_dir)
    track_ids = register_tracks([path])
    return {"track": read_track(path, track_ids[path.name]), "alreadyExists": already_exists}


@app.post("/api/imports/youtube", status_code=202)
def queue_youtube_import(details: YoutubeImport, request: Request, response: Response):
    try:
        video_id = youtube_video_id(details.url)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    job = submit_import(request.state.account.id, video_id)
    response.headers["Location"] = f"/api/imports/youtube/{job['id']}"
    return job


@app.get("/api/imports/youtube")
def latest_youtube_import(request: Request):
    return get_import(request.state.account.id)


@app.get("/api/imports/youtube/{job_id}")
def youtube_import_status(job_id: DatabaseId, request: Request):
    job = get_import(request.state.account.id, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy lượt nhập nhạc.")
    return job


class PlaylistCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    track_id: int | None = Field(default=None, alias="trackId", ge=1, le=MAX_DATABASE_ID)


def read_collections(db: sqlite3.Connection):
    playlists = {
        row["id"]: {"id": row["id"], "name": row["name"], "trackIds": []}
        for row in db.execute("SELECT id, name FROM playlists ORDER BY id")
    }
    for row in db.execute("SELECT playlist_id, track_id FROM playlist_tracks ORDER BY id"):
        playlists[row["playlist_id"]]["trackIds"].append(row["track_id"])

    return {
        "playlists": list(playlists.values()),
        "favoriteIds": [row["track_id"] for row in db.execute("SELECT track_id FROM favorites ORDER BY track_id")],
    }


def require_track(db: sqlite3.Connection, track_id: int) -> str:
    track = db.execute("SELECT filename FROM tracks WHERE id = ?", (track_id,)).fetchone()
    if track is None:
        raise HTTPException(status_code=404, detail="Track not found")
    return track["filename"]


@app.get("/api/tracks/{track_id}/artwork")
def get_track_artwork(track_id: DatabaseId):
    with open_database() as db:
        filename = require_track(db, track_id)

    try:
        pictures = ID3(music_dir / filename).getall("APIC")
    except (MutagenError, OSError):
        pictures = []

    images = [picture for picture in pictures if picture.mime in {"image/jpeg", "image/png", "image/webp", "image/gif"}]
    if not images:
        raise HTTPException(status_code=404, detail="Artwork not found")

    cover = next((image for image in images if image.type == PictureType.COVER_FRONT), images[0])
    return Response(cover.data, media_type=cover.mime, headers={"X-Content-Type-Options": "nosniff"})


@app.get("/api/collections")
def get_collections():
    with open_database() as db:
        return read_collections(db)


def insert_playlist_track(db: sqlite3.Connection, playlist_id: int, track_id: int):
    db.execute("""
        INSERT INTO playlist_tracks (playlist_id, track_id) VALUES (?, ?)
        ON CONFLICT (playlist_id, track_id) DO NOTHING
    """, (playlist_id, track_id))


@app.post("/api/playlists", status_code=201)
def create_playlist(playlist: PlaylistCreate):
    with open_database(write=True) as db:
        playlist_id = db.execute("INSERT INTO playlists (name) VALUES (?)", (playlist.name,)).lastrowid
        if playlist.track_id is not None:
            require_track(db, playlist.track_id)
            insert_playlist_track(db, playlist_id, playlist.track_id)
        return read_collections(db)


@app.delete("/api/playlists/{playlist_id}")
def delete_playlist(playlist_id: DatabaseId):
    with open_database(write=True) as db:
        db.execute("DELETE FROM playlist_tracks WHERE playlist_id = ?", (playlist_id,))
        db.execute("DELETE FROM playlists WHERE id = ?", (playlist_id,))
        return read_collections(db)


@app.put("/api/playlists/{playlist_id}/tracks/{track_id}")
def add_playlist_track(playlist_id: DatabaseId, track_id: DatabaseId):
    with open_database(write=True) as db:
        if db.execute("SELECT 1 FROM playlists WHERE id = ?", (playlist_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Playlist not found")
        require_track(db, track_id)
        insert_playlist_track(db, playlist_id, track_id)
        return read_collections(db)


@app.delete("/api/playlists/{playlist_id}/tracks/{track_id}")
def remove_playlist_track(playlist_id: DatabaseId, track_id: DatabaseId):
    with open_database(write=True) as db:
        db.execute(
            "DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?",
            (playlist_id, track_id),
        )
        return read_collections(db)


@app.put("/api/favorites/{track_id}")
def add_favorite(track_id: DatabaseId):
    with open_database(write=True) as db:
        require_track(db, track_id)
        db.execute(
            "INSERT INTO favorites (track_id) VALUES (?) ON CONFLICT (track_id) DO NOTHING",
            (track_id,),
        )
        return read_collections(db)


@app.delete("/api/favorites/{track_id}")
def remove_favorite(track_id: DatabaseId):
    with open_database(write=True) as db:
        db.execute("DELETE FROM favorites WHERE track_id = ?", (track_id,))
        return read_collections(db)
