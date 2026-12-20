"""zadiscorddrop: the data of the removed Discord bot goes, everything else stays."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate, _up

BEFORE, REVISION = "z9webplay", "zadiscorddrop"
DC, TG = 1076926540429926470, 5
PAY = ["sys:pay_stars", "sys:pay_crypto", "sys:pay_heleket", "sys:pay_back"]
GAMES = [("slot:play", 0), ("sys:wheel", 1), ("sys:tries", 1), ("screen:main", 2)]


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _buttons(db: Path, key: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT b.row, b.action FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = ? ORDER BY b.row, b.pos",
            (key,),
        ).fetchall()


def _old(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (?, 'tg', 0)", (TG,))
        conn.execute(
            "INSERT INTO users (id, first_name, blocked, platform) VALUES (?, 'dc', 0, 'dc')", (DC,)
        )
        conn.executemany(
            "INSERT INTO admins (user_id, added_by) VALUES (?, ?)", [(TG, TG), (DC, DC)]
        )
        conn.execute("INSERT INTO discord_users (id, display_name) VALUES (?, 'dc')", (DC,))
        for screen_id, key in ((1, "pay"), (2, "games"), (3, "wheel_spin")):
            conn.execute(
                "INSERT INTO screens (id, key, title, text, entities) VALUES (?, ?, '', '', '[]')",
                (screen_id, key),
            )
        rows = [(1, row, 0, action) for row, action in enumerate(PAY)]
        rows += [(2, row, pos, action) for pos, (action, row) in enumerate(GAMES)]
        rows += [(3, 0, 0, "sys:wheel"), (3, 1, 0, "sys:games")]
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (?, ?, ?, 'b', ?, 1)",
            rows,
        )
        conn.executemany(
            'INSERT INTO settings ("key", value) VALUES (?, ?)',
            [("heleket_enabled", "1"), ("discord_archive_channel_id", "7"), ("stars_enabled", "1")],
        )


async def test_the_discord_data_goes_and_the_rest_stays(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old(db)
    await _up(url, REVISION)
    await _up(url, REVISION)  # a second run changes nothing
    assert _rows(db, "SELECT id FROM users") == [(TG,)]
    assert _rows(db, "SELECT user_id FROM admins") == [(TG,)]
    assert "platform" not in {r[1] for r in _rows(db, "PRAGMA table_info('users')")}
    tables = {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert not tables & {"discord_users", "video_discord_sources"}
    assert _buttons(db, "pay") == [(0, "sys:pay_stars"), (1, "sys:pay_crypto"), (2, "sys:pay_back")]
    assert _buttons(db, "games") == [(0, "slot:play"), (1, "sys:tries"), (2, "screen:main")]
    assert _rows(db, "SELECT key FROM screens ORDER BY id") == [("pay",), ("games",)]
    keys = {key for (key,) in _rows(db, "SELECT key FROM settings")}
    assert "stars_enabled" in keys and not keys & {"heleket_enabled", "discord_archive_channel_id"}


async def test_the_downgrade_puts_the_empty_tables_back(tmp_path: Path) -> None:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old(db)
    await _up(url, REVISION)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT id, platform FROM users") == [(TG, "tg")]
    assert _rows(db, "SELECT COUNT(*) FROM discord_users") == [(0,)]
    assert _rows(db, "SELECT COUNT(*) FROM video_discord_sources") == [(0,)]
    await _up(url, REVISION)
    assert _rows(db, "SELECT id FROM users") == [(TG,)]
