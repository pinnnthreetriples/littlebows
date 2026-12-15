"""y2wording: «Колесо удачи» in the welcome and «на одну покупку обычных видео» in the newbie's
discount texts, only where the default text is untouched; the owner's own stay."""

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
from shop_bot.services.i18n import catalog, source_hash
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "y1gameprize", "y2wording"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "y2wording_game_name_discount_terms.py"
MANUAL = {"text": "Mein eigener Text", "entities": [], "manual": True, "src": "abcdefabcdef"}


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("wording_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MODULE = _module()


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _screens(db: Path) -> dict[str, tuple[str, str, dict]]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute('SELECT "key", title, text, texts FROM screens').fetchall()
    return {key: (title, text, json.loads(texts)) for key, title, text, texts in rows}


async def _db(tmp_path: Path, welcome: str | None = None) -> Path:
    """A base before the migration with the old defaults; the welcome has a shipped, an
    automatic and the owner's own translation."""
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    old_welcome = MODULE.WELCOME[0]
    auto = {"text": "Automatisch", "entities": [], "src": source_hash(old_welcome)}
    texts = {
        "en": {"text": MODULE.WELCOME_OLD["en"], "entities": []},
        "fr": auto,
        "de": MANUAL,
    }
    rows = [
        ("welcome", "Приветствие", welcome or old_welcome, texts),
        ("newbie_offer", "Оффер новичку", MODULE.OFFER[0], {}),
        ("ping_no_luck", "Новичку", MODULE.PING[0], {"uk": MODULE.PING_OLD["uk"]}),
        ("ping_luck_discount", "Новичку", MODULE.PING[0], {}),
        ("game_discount", "Скидка из рулетки", "x", {}),
    ]
    with closing(sqlite3.connect(db)) as conn, conn:
        for key, title, text, translations in rows:
            conn.execute(
                'INSERT INTO screens ("key", title, text, entities, texts) VALUES (?, ?, ?, ?, ?)',
                (key, title, text, "[]", json.dumps(translations)),
            )
    return db


def test_the_frozen_texts_are_the_shipped_ones() -> None:
    for key, (_, new, _, shipped) in MODULE.TEXTS.items():
        assert seed_data.SCREENS[key]["text"] == new, key
        for lang, text in shipped.items():
            assert catalog(lang)["screens"][key] == text, (key, lang)
    assert seed_data.SCREENS["game_discount"]["title"] == MODULE.TITLE[2]
    assert MODULE._hash("abc") == source_hash("abc")


async def test_untouched_defaults_get_the_new_texts_and_lose_stale_translations(
    tmp_path: Path,
) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    await asyncio.to_thread(_migrate, _url(db), "head")  # a second run changes nothing
    screens = _screens(db)
    assert screens["welcome"][1:] == (MODULE.WELCOME[1], {"de": MANUAL})
    assert "Колесе удачи" in screens["welcome"][1]
    for key in ("newbie_offer", "ping_no_luck", "ping_luck_discount"):
        assert "на одну покупку обычных видео" in screens[key][1] and screens[key][2] == {}
    assert screens["game_discount"][0] == "Скидка из игры"


async def test_a_text_the_owner_wrote_stays(tmp_path: Path) -> None:
    db = await _db(tmp_path, welcome="Мой текст про рулетку")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    title, text, texts = _screens(db)["welcome"]
    assert text == "Мой текст про рулетку" and set(texts) == {"en", "fr", "de"}


async def test_downgrade_puts_the_old_texts_back(tmp_path: Path) -> None:
    db = await _db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    screens = _screens(db)
    assert screens["welcome"][1] == MODULE.WELCOME[0]
    assert screens["newbie_offer"][1] == MODULE.OFFER[0]
    assert screens["game_discount"][0] == "Скидка из рулетки"
