"""Create an online consistent SQLite backup. Run as the budget service user."""
import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path

def backup(source, destination):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if not source.is_file() or source == destination:
        raise ValueError("Source must exist and differ from destination.")
    if destination.exists():
        raise FileExistsError("Choose a new backup path.")
    fd = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600)
    os.close(fd)
    try:
        with closing(sqlite3.connect(source.as_uri()+"?mode=ro", uri=True, timeout=10)) as src:
            with closing(sqlite3.connect(destination, timeout=10)) as dst:
                src.backup(dst)
                if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("Backup integrity check failed.")
    except BaseException:
        destination.unlink(missing_ok=True)
        raise

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source")
    p.add_argument("destination")
    a = p.parse_args()
    backup(a.source, a.destination)
    print("Backup created and integrity checked. Keep it in protected storage.")
