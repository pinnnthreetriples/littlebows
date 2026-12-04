import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate, _up

BEFORE = "t9ownerdiscord"
REVISION = "u1screenmedia"
NEW = {"media_kind", "media_spoiler", "media_caption_above"}


def _columns(db: Path, table: str) -> set[str]:
    with closing(sqlite3.connect(db)) as conn:
        return {row[1] for row in conn.execute(f"PRAGMA table_info('{table}')")}


def _insert(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities, photo_file_id)"
            " VALUES (?, ?, 't', 'x', '[]', ?)",
            [(1, "with_photo", "ph"), (2, "plain", None), (3, "other", "gif")],
        )
        conn.execute(
            "INSERT INTO screen_versions (screen_id, lang, photo_file_id, text, entities)"
            " VALUES (1, 'ru', 'old-ph', 'x', '[]')"
        )


def _rows(db: Path, table: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            f"SELECT photo_file_id, media_kind, media_spoiler, media_caption_above"  # noqa: S608 - fixed names
            f" FROM {table} ORDER BY id"
        ).fetchall()


async def test_existing_screens_stay_photos(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    assert not NEW & _columns(db, "screens")
    _insert(db)
    await _up(url, REVISION)
    await _up(url, REVISION)  # a second run changes nothing
    assert NEW <= _columns(db, "screens") and NEW <= _columns(db, "screen_versions")
    assert _rows(db, "screens") == [
        ("ph", "photo", 0, 0),
        (None, "photo", 0, 0),
        ("gif", "photo", 0, 0),
    ]
    assert _rows(db, "screen_versions") == [("old-ph", "photo", 0, 0)]


async def test_a_half_applied_run_is_finished(tmp_path: Path) -> None:
    db = tmp_path / "half.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:  # the first column landed, then it stopped
        conn.execute(
            "ALTER TABLE screens ADD COLUMN media_kind VARCHAR(12) DEFAULT 'photo' NOT NULL"
        )
    await _up(url, REVISION)
    assert NEW <= _columns(db, "screens") and NEW <= _columns(db, "screen_versions")


async def test_downgrade_drops_the_columns_and_the_media_the_old_code_cannot_send(
    tmp_path: Path,
) -> None:
    db = tmp_path / "down.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _insert(db)
    await _up(url, REVISION)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE screens SET media_kind = 'video', media_spoiler = 1 WHERE id = 3")
        conn.execute("UPDATE screen_versions SET media_kind = 'animation' WHERE id = 1")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    await asyncio.to_thread(command.downgrade, config, BEFORE)  # a second run changes nothing
    assert not NEW & _columns(db, "screens") and not NEW & _columns(db, "screen_versions")
    with closing(sqlite3.connect(db)) as conn:
        screens = conn.execute("SELECT id, photo_file_id FROM screens ORDER BY id").fetchall()
        versions = conn.execute("SELECT photo_file_id FROM screen_versions").fetchall()
    assert screens == [(1, "ph"), (2, None), (3, None)]
    assert versions == [(None,)]
