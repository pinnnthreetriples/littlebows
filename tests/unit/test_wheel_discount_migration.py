"""w1wheeldiscount adds only: `game_prizes.discount_pct`, `game_plays.discount_pct`, the table
`won_discounts` and the «game_discount» screen of a seeded base. No prize, weight or setting is
touched; it runs on an empty base and twice over the head, and goes back."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "v3samples", "w1wheeldiscount"
PRIZES = (
    "SELECT id, videos_count, tries_count, weight, paid_weight, title FROM game_prizes ORDER BY id"
)


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


def _tables(db: Path) -> set[str]:
    return {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}


def _columns(db: Path, table: str) -> set[str]:
    return {r[1] for r in _rows(db, f"PRAGMA table_info({table})")}


def _screen(db: Path) -> list[tuple]:
    return _rows(
        db,
        "SELECT screens.title, screens.text, buttons.text, buttons.action "
        "FROM screens JOIN buttons ON buttons.screen_id = screens.id "
        "WHERE screens.\"key\" = 'game_discount' ORDER BY buttons.row",
    )


async def _seeded_before(tmp_path: Path) -> Path:
    """A base like the owner's: seeded, with the wheel's prizes and settings as he set them."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
        # the wheel as the owner tuned it, not as the migrations seeded it
        conn.execute(
            "UPDATE game_prizes SET weight = 40, paid_weight = 7, title = 'Пусто' WHERE id = 1"
        )
        conn.execute("DELETE FROM game_prizes WHERE tier_id = 1 AND videos_count > 1")
        conn.execute(
            "INSERT OR REPLACE INTO settings (\"key\", value) VALUES ('game_week_video_cap', '1')"
        )
    return db


async def test_a_seeded_base_keeps_every_prize_and_setting_and_gets_the_screen(
    tmp_path: Path,
) -> None:
    db = await _seeded_before(tmp_path)
    prizes, settings = _rows(db, PRIZES), _rows(db, "SELECT * FROM settings ORDER BY 1")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), THIS)  # a second run changes nothing
    assert _rows(db, PRIZES) == prizes  # the owner's wheel as it was: no sector added or reweighed
    assert _rows(db, "SELECT * FROM settings ORDER BY 1") == settings
    assert _rows(db, "SELECT DISTINCT discount_pct FROM game_prizes") == [(0,)]
    await asyncio.to_thread(_migrate, _url(db), "head")  # y2wording renames its title
    spec = seed_data.SCREENS["game_discount"]
    wanted = [
        (spec["title"], spec["text"], button["text"], button["action"])
        for row in spec["rows"]
        for button in row
    ]
    assert _screen(db) == wanted
    assert "won_discounts" in _tables(db) and "discount_pct" in _columns(db, "game_plays")
    assert _rows(db, "PRAGMA foreign_key_check") == []


async def test_an_empty_base_gets_the_columns_and_leaves_the_screen_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "new.db"
    await asyncio.to_thread(_migrate, _url(db), "head")
    assert "won_discounts" in _tables(db)
    assert "discount_pct" in _columns(db, "game_prizes") & _columns(db, "game_plays")
    assert _screen(db) == []


async def test_a_screen_the_owner_has_is_kept(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_discount', 'Мой', 'мой текст', '[]', '{}')"
        )
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _rows(db, "SELECT text FROM screens WHERE \"key\" = 'game_discount'") == [("мой текст",)]


async def test_downgrade_drops_what_it_added(tmp_path: Path) -> None:
    db = await _seeded_before(tmp_path)
    prizes = _rows(db, PRIZES)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert "won_discounts" not in _tables(db)
    assert "discount_pct" not in _columns(db, "game_prizes") | _columns(db, "game_plays")
    assert _rows(db, "SELECT 1 FROM screens WHERE \"key\" = 'game_discount'") == []
    assert _rows(db, PRIZES) == prizes
