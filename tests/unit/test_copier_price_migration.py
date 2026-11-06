import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE = "c5a9e1d7f3b2"
AFTER = "a8c3e5f1b724"  # a later migration drops the copier's table


def _migrate(url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, revision)


async def test_old_tasks_keep_working_and_count_as_free(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, blocked) VALUES (1, '', 0, 0, 0)"
        )
        conn.execute(
            "INSERT INTO copier_tasks (user_id, source, target, status) VALUES (1, 's', 't', 'failed')"
        )
    await asyncio.to_thread(_migrate, url, AFTER)
    await asyncio.to_thread(_migrate, url, AFTER)  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute("SELECT charged_cents, refunded_cents FROM copier_tasks").fetchone()
    assert row == (0, 0)  # a task from before the price was never charged, so never refunded
