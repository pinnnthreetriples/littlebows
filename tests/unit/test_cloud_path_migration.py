import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE = "a3e6c9d1f457"
AFTER = "b5d2e8f1a374"


def _columns(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        return [row[1] for row in conn.execute("PRAGMA table_info(video_links)")]


def _downgrade(url: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.downgrade(config, BEFORE)


async def test_links_keep_their_rows_and_the_column_comes_and_goes(tmp_path: Path) -> None:
    db = tmp_path / "cloud.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    assert "cloud_path" not in _columns(db)
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("INSERT INTO video_links (url) VALUES ('https://mega.nz/file/a#1')")
        conn.commit()
    await asyncio.to_thread(_migrate, url, AFTER)
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT url, cloud_path FROM video_links").fetchall() == [
            ("https://mega.nz/file/a#1", None)
        ]
    await asyncio.to_thread(_downgrade, url)
    assert "cloud_path" not in _columns(db)
