"""u9newbieoffer adds only: `personal_discounts`, `newbie_runs.offer_at` and the «newbie_offer»
screen of a seeded base; it runs on an empty base and twice over the head, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "u8videocounts", "u9newbieoffer"


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _tables(db: Path) -> set[str]:
    return {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}


def _offer(db: Path) -> list[tuple]:
    return _rows(
        db,
        "SELECT screens.title, screens.text, buttons.text, buttons.action, buttons.style "
        "FROM screens JOIN buttons ON buttons.screen_id = screens.id "
        "WHERE screens.\"key\" = 'newbie_offer' ORDER BY buttons.row",
    )


async def _seeded_before(tmp_path: Path) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'a', 0)")
        conn.execute(
            "INSERT INTO newbie_runs (user_id, scenario_id, step, started_at, last_play_at, "
            "finished_at) VALUES (1, 1, 5, '2026-11-01', '2026-11-01', '2026-11-01')"
        )
    return db


async def test_a_seeded_base_gets_the_screen_and_its_old_runs_no_offer(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), "head")
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    spec = seed_data.SCREENS["newbie_offer"]
    wanted = [
        (spec["title"], spec["text"], button["text"], button["action"], button["style"])
        for row in spec["rows"]
        for button in row
    ]
    assert _offer(db) == wanted
    assert "personal_discounts" in _tables(db)
    assert _rows(db, "SELECT offer_at FROM newbie_runs") == [(None,)]
    assert _rows(db, "PRAGMA foreign_key_check") == []


async def test_an_empty_base_gets_the_tables_and_leaves_the_screen_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert "personal_discounts" in _tables(db)
    assert "offer_at" in {r[1] for r in _rows(db, "PRAGMA table_info(newbie_runs)")}
    assert _offer(db) == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('newbie_offer', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'newbie_offer'") == [("мой текст",)]


async def test_downgrade_drops_what_it_added(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "personal_discounts" not in _tables(db)
    assert "offer_at" not in {r[1] for r in _rows(db, "PRAGMA table_info(newbie_runs)")}
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'newbie_offer'") == []
