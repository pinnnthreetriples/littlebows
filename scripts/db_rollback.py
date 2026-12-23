"""Puts the database back after a failed deploy, but only when the new code migrated it.

`scripts/deploy.sh` runs this on the server with the bot stopped, before it reinstalls the old code: the old code
cannot start on a database migrated by newer code (alembic: "Can't locate revision"). If neither the migration
revision nor the schema changed, the live database stays as it is (nothing is lost). If one did, the live database is
first copied next to the backup as `<backup>.failed.db`, so orders written in the failed minutes can still be
recovered by hand.

Usage: python db_rollback.py <live.db> <backup.db>
"""

import sqlite3
import sys
from contextlib import closing, suppress
from pathlib import Path


def revision(path: Path) -> str | None:
    with closing(sqlite3.connect(path)) as db:
        try:
            row = db.execute("SELECT version_num FROM alembic_version").fetchone()
        except sqlite3.OperationalError:
            return None
    return row[0] if row else None


def schema(path: Path) -> list[tuple]:
    """The tables, indexes, triggers and views, without those SQLite makes for itself (sqlite_stat1)."""
    with closing(sqlite3.connect(path)) as db:
        return db.execute(
            "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' ORDER BY type, name"
        ).fetchall()


def copy(src: Path, dst: Path) -> None:
    with closing(sqlite3.connect(src)) as a, closing(sqlite3.connect(dst)) as b:
        a.backup(b)


def drop_broadcasts(path: Path) -> None:
    """The backup knows less about a broadcast being sent than the people who already got it: the old code must not
    continue it from there and write to them twice."""
    with closing(sqlite3.connect(path)) as db, db, suppress(sqlite3.OperationalError):  # no such table yet
        db.execute("DELETE FROM one_off_broadcasts")


def rollback(live: Path, backup: Path) -> bool:
    """True when the live database was replaced by the backup."""
    if revision(live) == revision(backup) and schema(live) == schema(backup):
        return False
    copy(live, backup.with_suffix(".failed.db"))
    copy(backup, live)
    drop_broadcasts(live)
    return True


if __name__ == "__main__":
    live, backup = Path(sys.argv[1]), Path(sys.argv[2])
    if rollback(live, backup):
        print(
            f"Database migrated by the failed release: restored {backup}; the failed one kept as "
            f"{backup.with_suffix('.failed.db')}"
        )
    else:
        print("Database revision and schema unchanged: kept as it is")
