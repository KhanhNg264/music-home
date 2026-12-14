import hashlib
import hmac
import secrets
import sqlite3
from contextlib import closing
from getpass import getpass
from os import getenv
from threading import BoundedSemaphore
from time import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints

if __package__:
    from .database import data_dir, database_path, open_database
else:
    from database import data_dir, database_path, open_database


SECURE_COOKIES = getenv("MUSIC_HOME_SECURE_COOKIE") == "1"
SESSION_COOKIE = "__Host-MusicHomeSession" if SECURE_COOKIES else "MusicHomeSession"
SESSION_SECONDS = 7 * 24 * 60 * 60
LOGIN_WINDOW = 5 * 60
LOGIN_ATTEMPTS = 8
PASSWORD_MIN_LENGTH = 10
PASSWORD_MAX_LENGTH = 128
LOGIN_FAILURE = "Tên đăng nhập hoặc mật khẩu không đúng."
LOGIN_LIMITED = "Quá nhiều lần đăng nhập. Hãy thử lại sau."
AUTH_REQUIRED = "Vui lòng đăng nhập."
ADMIN_REQUIRED = "Bạn cần quyền quản trị viên."
PUBLIC_REQUESTS = {
    ("GET", "/api/auth/session"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/logout"),
}
password_slots = BoundedSemaphore(2)
router = APIRouter()

Role = Literal["admin", "member"]
Username = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")]
NewPassword = Annotated[str, StringConstraints(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)]


class Account(BaseModel):
    id: int
    username: str
    role: Role


class Login(BaseModel):
    username: Username
    password: Annotated[str, StringConstraints(min_length=1, max_length=PASSWORD_MAX_LENGTH)]


class AccountCreate(BaseModel):
    username: Username
    password: NewPassword
    role: Role = "member"


class AccountUpdate(BaseModel):
    username: Username
    role: Role
    password: NewPassword | None = None


def initialize_auth(db: sqlite3.Connection):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL COLLATE NOCASE UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'member'))
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY NOT NULL,
            account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS sessions_by_account ON sessions (account_id);
        CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions (expires_at);
        CREATE TABLE IF NOT EXISTS login_attempts (
            username TEXT PRIMARY KEY NOT NULL COLLATE NOCASE,
            attempts INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS login_attempts_by_expiry ON login_attempts (expires_at);
    """)


def password_key(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**16, r=8, p=2, maxmem=128 * 1024**2, dklen=32,
    )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}:{password_key(password, salt).hex()}"


def password_matches(password: str, password_hash: str | None) -> bool:
    # A nonexistent account takes the same password hashing work.
    salt, expected = (bytes(16), bytes(32))
    if password_hash is not None:
        salt_hex, expected_hex = password_hash.split(":")
        salt, expected = bytes.fromhex(salt_hex), bytes.fromhex(expected_hex)
    return hmac.compare_digest(password_key(password, salt), expected) and password_hash is not None


def public_account(row: sqlite3.Row) -> Account:
    return Account(id=row["id"], username=row["username"], role=row["role"])


def session_digest(request: Request) -> str | None:
    token = request.cookies.get(SESSION_COOKIE, "")
    if len(token) == 43 and token.isascii():
        return hashlib.sha256(token.encode("ascii")).hexdigest()
    return None


def session_account(db: sqlite3.Connection, token_hash: str | None) -> Account | None:
    if token_hash is None:
        return None
    row = db.execute("""
        SELECT a.id, a.username, a.role
        FROM sessions AS s JOIN accounts AS a ON a.id = s.account_id
        WHERE s.token_hash = ? AND s.expires_at > ?
    """, (token_hash, int(time()))).fetchone()
    return public_account(row) if row else None


def current_account(request: Request) -> Account | None:
    token_hash = session_digest(request)
    if token_hash is None:
        return None
    with open_database() as db:
        return session_account(db, token_hash)


async def protect_requests(request: Request, call_next):
    status = None
    detail = None
    if (request.method, request.url.path) not in PUBLIC_REQUESTS:
        request.state.account = await run_in_threadpool(current_account, request)
        if request.state.account is None:
            status, detail = 401, AUTH_REQUIRED
    # Browsers can send this custom header only on same-origin requests or after a CORS preflight.
    if status is None and request.method not in {"GET", "HEAD", "OPTIONS"}:
        if request.headers.get("X-Music-Home-Request") != "1":
            status, detail = 403, "Yêu cầu không hợp lệ."
    response = JSONResponse({"detail": detail}, status_code=status) if status is not None else await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response


def check_admin(account: Account | None):
    if account is None:
        raise HTTPException(status_code=401, detail=AUTH_REQUIRED)
    if account.role != "admin":
        raise HTTPException(status_code=403, detail=ADMIN_REQUIRED)


def require_admin(request: Request):
    check_admin(request.state.account)


def check_admin_session(db: sqlite3.Connection, request: Request):
    check_admin(session_account(db, session_digest(request)))


def reserve_login_attempt(username: str) -> sqlite3.Row | None:
    now = int(time())
    with open_database(write=True) as db:
        db.execute("DELETE FROM login_attempts WHERE expires_at <= ?", (now,))
        attempt = db.execute(
            "SELECT attempts, expires_at FROM login_attempts WHERE username = ?", (username,),
        ).fetchone()
        if attempt and attempt["attempts"] >= LOGIN_ATTEMPTS:
            raise HTTPException(
                status_code=429, detail=LOGIN_LIMITED, headers={"Retry-After": str(attempt["expires_at"] - now)},
            )
        db.execute("""
            INSERT INTO login_attempts (username, attempts, expires_at) VALUES (?, 1, ?)
            ON CONFLICT (username) DO UPDATE SET attempts = attempts + 1
        """, (username, now + LOGIN_WINDOW))
        return db.execute("SELECT * FROM accounts WHERE username = ?", (username,)).fetchone()


@router.get("/api/auth/session")
def session(request: Request):
    return {"account": current_account(request)}


@router.post("/api/auth/login")
def login(credentials: Login, request: Request, response: Response) -> Account:
    if not password_slots.acquire(blocking=False):
        raise HTTPException(status_code=429, detail=LOGIN_LIMITED, headers={"Retry-After": "1"})
    try:
        row = reserve_login_attempt(credentials.username)
        password_hash = row["password_hash"] if row else None
        if not password_matches(credentials.password, password_hash) or row is None:
            raise HTTPException(status_code=401, detail=LOGIN_FAILURE)
    finally:
        password_slots.release()

    token = secrets.token_urlsafe(32)
    now = int(time())
    with open_database(write=True) as db:
        current = db.execute("SELECT * FROM accounts WHERE id = ?", (row["id"],)).fetchone()
        if current is None or current["password_hash"] != password_hash or current["username"] != row["username"]:
            raise HTTPException(status_code=401, detail=LOGIN_FAILURE)
        db.execute("DELETE FROM login_attempts WHERE username = ?", (current["username"],))
        db.execute("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?", (now, session_digest(request)))
        db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (
            hashlib.sha256(token.encode("ascii")).hexdigest(), current["id"], now + SESSION_SECONDS,
        ))

    response.set_cookie(
        SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax",
        secure=SECURE_COOKIES or request.url.scheme == "https",
    )
    return public_account(current)


@router.post("/api/auth/logout", status_code=204)
def logout(request: Request):
    token_hash = session_digest(request)
    if token_hash:
        with open_database(write=True) as db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE, httponly=True, samesite="lax", secure=SECURE_COOKIES or request.url.scheme == "https")
    return response


admin_router = APIRouter(prefix="/api/admin/accounts", dependencies=[Depends(require_admin)])


@admin_router.get("")
def list_accounts() -> list[Account]:
    with open_database() as db:
        return [public_account(row) for row in db.execute("SELECT id, username, role FROM accounts ORDER BY username")]


def find_account(db: sqlite3.Connection, account_id: int) -> sqlite3.Row:
    if 0 < account_id <= 2**63 - 1:
        row = db.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row:
            return row
    raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")


def protect_last_admin(db: sqlite3.Connection, current_role: str, new_role: Role | None):
    if current_role == "admin" and new_role != "admin":
        admin_count = db.execute("SELECT count(*) FROM accounts WHERE role = 'admin'").fetchone()[0]
        if admin_count == 1:
            raise HTTPException(status_code=409, detail="Cần giữ lại ít nhất một tài khoản quản trị viên.")


@admin_router.post("", status_code=201)
def create_account(details: AccountCreate, request: Request) -> Account:
    password_hash = hash_password(details.password)
    with open_database(write=True) as db:
        check_admin_session(db, request)
        try:
            result = db.execute("INSERT INTO accounts (username, password_hash, role) VALUES (?, ?, ?)", (
                details.username, password_hash, details.role,
            ))
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="Tên đăng nhập đã được sử dụng.") from error
        return public_account(find_account(db, result.lastrowid))


@admin_router.put("/{account_id}")
def update_account(account_id: int, details: AccountUpdate, request: Request) -> Account:
    password_hash = hash_password(details.password) if details.password is not None else None
    with open_database(write=True) as db:
        check_admin_session(db, request)
        account = find_account(db, account_id)
        protect_last_admin(db, account["role"], details.role)
        try:
            db.execute("UPDATE accounts SET username = ?, role = ?, password_hash = COALESCE(?, password_hash) WHERE id = ?", (
                details.username, details.role, password_hash, account_id,
            ))
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="Tên đăng nhập đã được sử dụng.") from error
        db.execute("DELETE FROM sessions WHERE account_id = ?", (account_id,))
        db.execute("DELETE FROM login_attempts WHERE username IN (?, ?)", (account["username"], details.username))
        return public_account(find_account(db, account_id))


@admin_router.delete("/{account_id}", status_code=204)
def delete_account(account_id: int, request: Request):
    with open_database(write=True) as db:
        check_admin_session(db, request)
        account = find_account(db, account_id)
        protect_last_admin(db, account["role"], None)
        db.execute("DELETE FROM accounts WHERE id = ?", (account_id,))
        db.execute("DELETE FROM login_attempts WHERE username = ?", (account["username"],))
    return Response(status_code=204)


router.include_router(admin_router)


def create_initial_admin(password: str) -> bool:
    if not PASSWORD_MIN_LENGTH <= len(password) <= PASSWORD_MAX_LENGTH:
        raise ValueError(f"Use a password between {PASSWORD_MIN_LENGTH} and {PASSWORD_MAX_LENGTH} characters.")
    data_dir.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database_path)) as db:
        initialize_auth(db)
    password_hash = hash_password(password)
    with open_database(write=True) as db:
        existing = db.execute("SELECT 1 FROM accounts WHERE role = 'admin' OR username = 'admin'").fetchone()
        if existing:
            return False
        db.execute("INSERT INTO accounts (username, password_hash, role) VALUES ('admin', ?, 'admin')", (password_hash,))
    return True


if __name__ == "__main__":
    try:
        password = getpass("Initial admin password: ")
        if password != getpass("Confirm password: "):
            raise ValueError("Passwords differ.")
        print("Created the admin account." if create_initial_admin(password) else "An admin account already exists.")
    except ValueError as error:
        raise SystemExit(str(error)) from error
