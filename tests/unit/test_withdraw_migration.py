"""z4withdraw adds only the player's window columns, the payouts and the screen «withdraw_ready»:
as the seed has it, once, keeping the owner's own, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "z3luckprofile", "z4withdraw"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _seeded_before(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
        conn.execute(
            "INSERT INTO users (id, first_name, blocked, game_stars) VALUES (5, '', 0, 40)"
        )
    return db


async def test_a_seeded_base_gets_the_columns_the_table_and_the_screen(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), "head")
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    assert _rows(
        db, "SELECT withdraw_started_at, withdraw_seen, withdraw_notified, game_stars FROM users"
    ) == [(None, 0, 0, 40)]
    assert _rows(db, "SELECT count(*) FROM payouts") == [(0,)]
    spec = seed_data.SCREENS["withdraw_ready"]
    button = spec["rows"][0][0]
    assert _rows(
        db,
        "SELECT screens.title, screens.text, buttons.text, buttons.action, buttons.style "
        "FROM screens JOIN buttons ON buttons.screen_id = screens.id WHERE screens.\"key\" = 'withdraw_ready'",
    ) == [(spec["title"], spec["text"], button["text"], button["action"], button["style"])]


async def test_an_empty_base_leaves_the_screen_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'withdraw_ready'") == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('withdraw_ready', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'withdraw_ready'") == [
        ("мой текст",)
    ]
    assert _rows(
        db,
        "SELECT count(*) FROM buttons JOIN screens ON screens.id = screen_id WHERE \"key\" = 'withdraw_ready'",
    ) == [(0,)]


async def test_downgrade_drops_what_it_added(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'withdraw_ready'") == []
    assert _rows(db, "SELECT name FROM sqlite_master WHERE name = 'payouts'") == []
    assert _rows(db, "SELECT game_stars FROM users") == [(40,)]
