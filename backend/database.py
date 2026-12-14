import sqlite3
from contextlib import closing, contextmanager
from os import getenv
from pathlib import Path


data_dir = Path(getenv("MUSIC_HOME_DATA_DIR") or Path(__file__).resolve().parent).resolve()
database_path = data_dir / "library.sqlite3"


@contextmanager
def open_database(*, write: bool = False):
    with closing(sqlite3.connect(database_path)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db
