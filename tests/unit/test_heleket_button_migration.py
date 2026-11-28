"""The «💲 Оплатить криптой» button reaches a database that already has the payment screen."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

BEFORE, REVISION = "t6discordidentity", "t7discordpay"


def _migrate(url: str, revision: str) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, revision)


def _actions(db: Path) -> list[tuple[int, str]]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT b.row, b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = 'pay' ORDER BY b.row"
        ).fetchall()


async def test_the_button_lands_under_cryptobot_once(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    old = ["sys:pay_stars", "sys:pay_crypto", "sys:pay_free", "sys:pay_back"]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (9, 'pay', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (9, ?, 0, 'b', ?, 1)",
            list(enumerate(old)),
        )
    await asyncio.to_thread(_migrate, url, REVISION)
    expected = [*old[:2], "sys:pay_heleket", *old[2:]]
    assert _actions(db) == list(enumerate(expected))
    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert [a for _, a in _actions(db)] == old


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


async def test_a_database_without_the_screen_is_left_alone(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
    await asyncio.to_thread(_migrate, url, REVISION)
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT COUNT(*) FROM buttons").fetchone() == (0,)
