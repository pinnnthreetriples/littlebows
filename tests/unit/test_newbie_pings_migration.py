"""v1newbiepings: the table `newbie_pings` and the five «ping_*» screens of a seeded base; the
notification «Скидка новичкам» is switched off and keeps its rule and statistics; it runs on an
empty base and twice over the head, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "u9newbieoffer", "v1newbiepings"
KEYS = tuple(seed_data.PING_SCREENS)
NOTICE = (
    "INSERT INTO auto_notices (title, enabled, screen_key, delay_minutes, audience, stop_on, "
    "promo_value, promo_hours, promo_prefix, timer, code_line, timer_line, expired_line, "
    "used_line, line_entities, line_texts, fast_first, fast_last, sort) VALUES "
    "(:t, 1, :k, 30, 'new', '[]', 50, 24, 'NEW', 1, '', '', '', '', '{}', '{}', 10, 10, 0)"
)


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _tables(db: Path) -> set[str]:
    return {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}


def _screens(db: Path) -> list[tuple]:
    return _rows(
        db,
        'SELECT screens."key", screens.title, screens.text, buttons.text, buttons.action, '
        "buttons.style FROM screens JOIN buttons ON buttons.screen_id = screens.id "
        "WHERE screens.\"key\" LIKE 'ping_%' ORDER BY screens.id",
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
        conn.execute(NOTICE, {"t": "Скидка новичкам", "k": "notice:1"})
        conn.execute(NOTICE, {"t": "Обновление", "k": "notice:2"})
        conn.execute(
            "INSERT INTO notice_sends (notice_id, user_id, status, shown, sent_at, touched_at) "
            "SELECT id, 1, 'done', '', '2026-11-01', '2026-11-01' FROM auto_notices LIMIT 1"
        )
    return db


async def test_a_seeded_base_gets_the_screens_and_the_old_rule_is_off(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), "head")
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    wanted = [
        (key, spec["title"], spec["text"], button["text"], button["action"], button["style"])
        for key, spec in seed_data.PING_SCREENS.items()
        for row in spec["rows"]
        for button in row
    ]
    assert _screens(db) == wanted
    assert "newbie_pings" in _tables(db)
    notices = _rows(db, "SELECT title, enabled FROM auto_notices ORDER BY id")
    assert notices == [("Скидка новичкам", 0), ("Обновление", 1)]
    assert _rows(db, "SELECT count(*) FROM notice_sends") == [(1,)]  # its statistics stay
    assert _rows(db, "PRAGMA foreign_key_check") == []


async def test_an_empty_base_gets_the_table_and_leaves_the_screens_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert "newbie_pings" in _tables(db) and _screens(db) == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('ping_burns', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'ping_burns'") == [("мой текст",)]
    assert len(_screens(db)) == len(KEYS) - 1


async def test_downgrade_drops_what_it_added_and_leaves_the_rule_off(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "newbie_pings" not in _tables(db) and _screens(db) == []
    assert _rows(db, "SELECT enabled FROM auto_notices ORDER BY id") == [(0,), (1,)]
