import asyncio
import json
import logging
import sqlite3
from collections.abc import Callable
from dataclasses import dataclass
from time import time
from uuid import uuid4

from fastapi import HTTPException

if __package__:
    from .database import open_database
    from .youtube_import import ConversionError, ConverterUnavailable
else:
    from database import open_database
    from youtube_import import ConversionError, ConverterUnavailable


log = logging.getLogger(__name__)
LEASE_SECONDS = 45
HEARTBEAT_SECONDS = 10


@dataclass(frozen=True)
class ImportClaim:
    id: int
    video_id: str
    token: str


def initialize_imports(db: sqlite3.Connection):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS youtube_imports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
            video_id TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
            worker_token TEXT,
            lease_until REAL,
            result TEXT,
            error TEXT
        );
        CREATE UNIQUE INDEX IF NOT EXISTS one_active_youtube_import
            ON youtube_imports ((1)) WHERE status IN ('queued', 'running');
        CREATE INDEX IF NOT EXISTS youtube_imports_by_account ON youtube_imports (account_id, id);
    """)


def serialize_job(job: sqlite3.Row) -> dict:
    response = {"id": job["id"], "videoId": job["video_id"], "status": job["status"]}
    if job["status"] == "completed":
        response["result"] = json.loads(job["result"])
    elif job["status"] == "failed":
        response["error"] = job["error"]
    return response


def submit_import(account_id: int, video_id: str) -> dict:
    with open_database(write=True) as db:
        active = db.execute("SELECT * FROM youtube_imports WHERE status IN ('queued', 'running')").fetchone()
        if active:
            if active["account_id"] == account_id and active["video_id"] == video_id:
                return serialize_job(active)
            raise HTTPException(status_code=409, detail="Đang chuyển đổi một video khác. Hãy thử lại sau.")
        cursor = db.execute(
            "INSERT INTO youtube_imports (account_id, video_id, status) SELECT id, ?, 'queued' FROM accounts WHERE id = ?",
            (video_id, account_id),
        )
        if not cursor.rowcount:
            raise HTTPException(status_code=401, detail="Vui lòng đăng nhập.")
        return {"id": cursor.lastrowid, "videoId": video_id, "status": "queued"}


def get_import(account_id: int, job_id: int | None = None) -> dict | None:
    with open_database() as db:
        if job_id is None:
            row = db.execute(
                "SELECT * FROM youtube_imports WHERE account_id = ? ORDER BY id DESC LIMIT 1", (account_id,),
            ).fetchone()
        else:
            row = db.execute(
                "SELECT * FROM youtube_imports WHERE account_id = ? AND id = ?", (account_id, job_id),
            ).fetchone()
    return serialize_job(row) if row else None


def claim_import() -> ImportClaim | None:
    with open_database() as db:
        job = db.execute("""
            SELECT id, video_id FROM youtube_imports
            WHERE status = 'queued' OR (status = 'running' AND lease_until <= ?)
        """, (time(),)).fetchone()
    if job is None:
        return None
    claim = ImportClaim(job["id"], job["video_id"], uuid4().hex)
    now = time()
    with open_database(write=True) as db:
        updated = db.execute("""
            UPDATE youtube_imports SET status = 'running', worker_token = ?, lease_until = ?
            WHERE id = ? AND (status = 'queued' OR (status = 'running' AND lease_until <= ?))
        """, (claim.token, now + LEASE_SECONDS, claim.id, now)).rowcount
    return claim if updated else None


def renew_claim(claim: ImportClaim):
    with open_database(write=True) as db:
        db.execute(
            "UPDATE youtube_imports SET lease_until = ? WHERE id = ? AND worker_token = ?",
            (time() + LEASE_SECONDS, claim.id, claim.token),
        )


def finish_import(claim: ImportClaim, result: dict | None, error: str | None):
    status = "failed" if error is not None else "completed"
    encoded_result = json.dumps(result) if result is not None else None
    with open_database(write=True) as db:
        db.execute("""
            UPDATE youtube_imports
            SET status = ?, result = ?, error = ?, worker_token = NULL, lease_until = NULL
            WHERE id = ? AND worker_token = ?
        """, (status, encoded_result, error, claim.id, claim.token))


def convert_safely(convert: Callable[[str], dict], video_id: str) -> tuple[dict | None, str | None]:
    try:
        return convert(video_id), None
    except (ConversionError, ConverterUnavailable) as error:
        return None, str(error)
    except Exception:
        log.exception("Could not finish YouTube import %s", video_id)
        return None, "Không lưu được tệp MP3 vào thư viện. Hãy thử lại."


async def run_import_worker(convert: Callable[[str], dict]):
    while True:
        try:
            claim = await asyncio.to_thread(claim_import)
            if claim is None:
                await asyncio.sleep(1)
                continue
            conversion = asyncio.create_task(asyncio.to_thread(convert_safely, convert, claim.video_id))
            try:
                while not conversion.done():
                    done, _ = await asyncio.wait({conversion}, timeout=HEARTBEAT_SECONDS)
                    if not done:
                        try:
                            await asyncio.to_thread(renew_claim, claim)
                        except sqlite3.Error:
                            log.exception("Could not renew the YouTube import lease for job %s", claim.id)
                result, error = conversion.result()
                await asyncio.to_thread(finish_import, claim, result, error)
            finally:
                # A replacement worker can reclaim this job after the lease expires.
                conversion.cancel()
        except sqlite3.Error:
            log.exception("The YouTube import worker could not access the database")
            await asyncio.sleep(1)
