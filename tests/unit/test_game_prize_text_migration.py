"""zo1gameprize: the won video's text names no game, only where the default is untouched; the
owner's own text, formatting and translations stay."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import ModuleType

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from shop_bot.services.i18n import catalog
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zn1trykeymoves", "zo1gameprize"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "zo1gameprize_prize_of_any_game.py"
MANUAL = {"text": "Mein eigener Text", "entities": [], "manual": True}
SHIPPED = {"text": "Shipped old text", "entities": []}
TRANSLATIONS = {"en": SHIPPED, "de": MANUAL}
BOLD = [{"type": "bold", "offset": 0, "length": 2}]


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("game_prize_text_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MODULE = _module()


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _screen(db: Path) -> tuple[str, list, dict] | None:
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute(
            """SELECT text, entities, texts FROM screens WHERE "key" = 'game_prize'"""
        ).fetchone()
    return None if row is None else (row[0], json.loads(row[1]), json.loads(row[2]))


async def _db(tmp_path: Path, text: str = MODULE.OLD, entities: list | None = None) -> Path:
    """A base before the migration with the screen «game_prize» as given."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("""DELETE FROM screens WHERE "key" = 'game_prize'""")
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) VALUES (?, ?, ?, ?, ?)',
            (
                "game_prize",
                "Экран",
                text,
                json.dumps(entities or []),
                json.dumps(TRANSLATIONS),
            ),
        )
    return db


async def _downgrade(db: Path) -> None:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)


def test_the_frozen_text_is_the_shipped_one() -> None:
    assert seed_data.SCREENS["game_prize"]["text"] == MODULE.NEW
    for lang in ("en", "uk", "ar"):
        assert catalog(lang)["screens"]["game_prize"], lang


async def test_the_untouched_default_is_rewritten_and_stale_translations_go(
    tmp_path: Path,
) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _screen(db) == (MODULE.NEW, [], {"de": MANUAL})
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    assert _screen(db) == (MODULE.NEW, [], {"de": MANUAL})


async def test_the_owners_own_text_stays(tmp_path: Path) -> None:
    db = await _db(tmp_path, text="Мой приз")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _screen(db) == ("Мой приз", [], TRANSLATIONS)


async def test_a_formatted_text_stays(tmp_path: Path) -> None:
    db = await _db(tmp_path, entities=BOLD)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _screen(db) == (MODULE.OLD, BOLD, TRANSLATIONS)


async def test_downgrade_puts_the_old_text_back(tmp_path: Path) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await _downgrade(db)
    assert _screen(db) == (MODULE.OLD, [], {"de": MANUAL})


async def test_an_empty_base_passes(tmp_path: Path) -> None:
    db = tmp_path / "empty.db"
    await asyncio.to_thread(_migrate, _url(db), THIS)
    assert _screen(db) is None
    await _downgrade(db)
    assert _screen(db) is None
