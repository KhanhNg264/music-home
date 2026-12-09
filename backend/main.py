import sqlite3
from contextlib import asynccontextmanager, closing, contextmanager
from pathlib import Path
from threading import Lock
from typing import Annotated
from urllib.parse import quote

from fastapi import FastAPI, HTTPException
from fastapi import Path as ApiPath
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from mutagen import File, MutagenError
from mutagen.id3 import ID3, PictureType
from pydantic import BaseModel, Field, StringConstraints

if __package__:
    from .youtube_import import ConversionError, ConverterUnavailable, import_youtube, youtube_video_id
else:
    from youtube_import import ConversionError, ConverterUnavailable, import_youtube, youtube_video_id

backend_dir = Path(__file__).resolve().parent
music_dir = backend_dir / "music"
database_path = backend_dir / "library.sqlite3"
MAX_DATABASE_ID = 2**63 - 1
DatabaseId = Annotated[int, ApiPath(ge=1, le=MAX_DATABASE_ID)]
conversion_lock = Lock()


@contextmanager
def open_database(*, write: bool = False):
    with closing(sqlite3.connect(database_path)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    music_dir.mkdir(exist_ok=True)
    with closing(sqlite3.connect(database_path)) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS tracks (
                id INTEGER PRIMARY KEY,
                filename TEXT NOT NULL UNIQUE
            );
            CREATE TABLE IF NOT EXISTS playlists (
                id INTEGER PRIMARY KEY,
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
    yield


app = FastAPI(lifespan=lifespan)
app.mount("/audio", StaticFiles(directory=music_dir, check_dir=False), name="audio")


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


@app.post("/api/imports/youtube")
def import_youtube_track(request: YoutubeImport):
    try:
        video_id = youtube_video_id(request.url)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    if not conversion_lock.acquire(blocking=False):
        raise HTTPException(status_code=409, detail="Đang chuyển đổi một video khác. Hãy thử lại sau.")

    try:
        path, already_exists = import_youtube(video_id, music_dir)
        track_ids = register_tracks([path])
        return {"track": read_track(path, track_ids[path.name]), "alreadyExists": already_exists}
    except ConverterUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except ConversionError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except OSError as error:
        raise HTTPException(status_code=500, detail="Không lưu được tệp MP3 vào thư viện.") from error
    finally:
        conversion_lock.release()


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
