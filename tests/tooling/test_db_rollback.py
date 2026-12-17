"""The database step of a failed deploy (scripts/db_rollback.py, run by scripts/deploy.sh)."""

import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

_SPEC = importlib.util.spec_from_file_location(
    "db_rollback", Path(__file__).parents[2] / "scripts" / "db_rollback.py"
)
assert _SPEC and _SPEC.loader
db_rollback = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(db_rollback)


def make(path: Path, revision: str, orders: int) -> Path:
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("CREATE TABLE alembic_version (version_num TEXT)")
        db.execute("INSERT INTO alembic_version VALUES (?)", (revision,))
        db.execute("CREATE TABLE orders (id INTEGER)")
        db.executemany("INSERT INTO orders VALUES (?)", [(i,) for i in range(orders)])
    return path


def orders(path: Path) -> int:
    with closing(sqlite3.connect(path)) as db:
        return db.execute("SELECT count(*) FROM orders").fetchone()[0]


def test_a_migrated_database_is_put_back_and_the_failed_one_kept(tmp_path: Path) -> None:
    live = make(tmp_path / "bot.db", "new_head", orders=5)
    backup = make(tmp_path / "app-1.db", "old_head", orders=3)

    assert db_rollback.rollback(live, backup)

    assert db_rollback.revision(live) == "old_head"
    assert orders(live) == 3
    failed = tmp_path / "app-1.failed.db"
    assert db_rollback.revision(failed) == "new_head"
    assert orders(failed) == 5


def test_a_broadcast_half_sent_is_not_continued_from_the_backup(tmp_path: Path) -> None:
    """The backup does not know who got it since: they would get it twice."""
    live = make(tmp_path / "bot.db", "new_head", orders=1)
    backup = make(tmp_path / "app-1.db", "old_head", orders=1)
    with closing(sqlite3.connect(backup)) as db, db:
        db.execute("CREATE TABLE one_off_broadcasts (cursor INTEGER)")
        db.execute("INSERT INTO one_off_broadcasts VALUES (102)")

    assert db_rollback.rollback(live, backup)

    with closing(sqlite3.connect(live)) as db:
        assert db.execute("SELECT * FROM one_off_broadcasts").fetchall() == []


def test_an_unmigrated_database_is_left_alone(tmp_path: Path) -> None:
    live = make(tmp_path / "bot.db", "same", orders=5)
    backup = make(tmp_path / "app-1.db", "same", orders=3)

    assert not db_rollback.rollback(live, backup)

    assert orders(live) == 5
    assert not (tmp_path / "app-1.failed.db").exists()


def test_a_database_without_alembic_counts_as_its_own_revision(tmp_path: Path) -> None:
    live = make(tmp_path / "bot.db", "head", orders=1)
    backup = tmp_path / "app-1.db"
    sqlite3.connect(backup).close()

    assert db_rollback.revision(backup) is None
    assert db_rollback.rollback(live, backup)
