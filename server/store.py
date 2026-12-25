"""SQLite persistence adapter. Keep SQL and transaction semantics here."""
import json
import os
import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime, timezone

def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)

class SQLiteStore:
    def __init__(self, path):
        self.path = path
        fd = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
        os.close(fd)
        with closing(self.connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS docs (
                    collection TEXT, id TEXT, body TEXT NOT NULL,
                    PRIMARY KEY(collection,id));
                CREATE TABLE IF NOT EXISTS audit (
                    id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL,
                    action TEXT NOT NULL, path TEXT NOT NULL, before TEXT, after TEXT);
            """)

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    @contextmanager
    def transaction(self, write=False):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db

    def read(self, db, collection, key):
        row = db.execute("SELECT body FROM docs WHERE collection=? AND id=?",
                         (collection, key)).fetchone()
        return json.loads(row[0]) if row else None

    def list(self, db, collection):
        return [(key, json.loads(raw)) for key, raw in db.execute(
            "SELECT id, body FROM docs WHERE collection=?", (collection,))]

    def write(self, db, collection, key, body, uid, action):
        prior = self.read(db, collection, key)
        db.execute("INSERT INTO docs VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET body=excluded.body",
                   (collection, key, encode(body)))
        db.execute("INSERT INTO audit(at,actor,action,path,before,after) VALUES(?,?,?,?,?,?)",
                   (datetime.now(timezone.utc).isoformat(), uid, action, collection + "/" + key,
                    encode(prior) if prior is not None else None, encode(body)))
