"""v1countstail: the three lines appended to a «videos_regular» text the owner edited."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import ModuleType

from aiogram.types import MessageEntity
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data
from shop_bot.services.entities import load_entities, utf16_len
from shop_bot.services.i18n import catalog, source_hash
from shop_bot.services.video_counts import fill
from tests.unit.test_migrations import _migrate

BEFORE, REVISION = "u9newbieoffer", "v1countstail"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "v1countstail_video_counts_tail.py"

# The owner's text on production with two of its translations as they are stored there.
PROD = (
    "🎬 Купить видео\n\n🏵В нашем архиве 5000+ уникальных видео.\n\n"
    "🎀Видеозаписей очень много — выпадает абсолютной рандом."
)
PROD_EN = (
    "🎬 Buy video Games\n\n🏵There are 5000+ unique videos in our archive.\n\n"
    "🎀There are a lot of videos — it drops out in absolute random."
)
PROD_UK = (
    "🎬 Придбати відео\n\n🏵У нашому архіві понад 5000 унікальних відео.\n\n"
    "Відео дуже 🎀багато — випадає в абсолютному випадковому порядку."
)
PROD_SRC = "b8e376295d3a"


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("video_counts_tail_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


MODULE = _module()


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    return config


def _screen(db: Path) -> tuple[str, list, dict]:
    with closing(sqlite3.connect(db)) as conn:
        text, entities, texts = conn.execute(
            "SELECT text, entities, texts FROM screens WHERE \"key\" = 'videos_regular'"
        ).fetchone()
    return text, json.loads(entities), json.loads(texts)


async def _db(tmp_path: Path, text: str, entities: list | None = None, texts: dict | None = None):
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) VALUES'
            " ('videos_regular', 'Видео: обычное', ?, ?, ?)",
            (text, json.dumps(entities or []), json.dumps(texts or {})),
        )
    return db


def _up(db: Path) -> None:
    _migrate(_url(db), REVISION)


def _prod_texts() -> dict:
    return {
        "en": {"text": PROD_EN, "entities": [], "src": PROD_SRC},
        "uk": {"text": PROD_UK, "entities": [], "src": PROD_SRC},
    }


def test_the_frozen_lines_are_the_shipped_ones() -> None:
    assert MODULE.BLOCK in seed_data.SCREENS["videos_regular"]["text"]
    for lang, block in MODULE.BLOCKS.items():
        assert block in catalog(lang)["screens"]["videos_regular"], lang
    assert MODULE._hash(PROD, []) == source_hash(PROD, []) == PROD_SRC


async def test_the_owners_text_and_its_translations_get_the_lines_at_the_end(
    tmp_path: Path,
) -> None:
    db = await _db(tmp_path, PROD, texts=_prod_texts())
    await asyncio.to_thread(_up, db)
    text, entities, texts = _screen(db)
    assert text == PROD + "\n\n" + MODULE.BLOCK
    assert entities == []
    src = source_hash(text, [])
    assert texts == {
        "en": {"text": PROD_EN + "\n\n" + MODULE.BLOCKS["en"], "entities": [], "src": src},
        "uk": {"text": PROD_UK + "\n\n" + MODULE.BLOCKS["uk"], "entities": [], "src": src},
    }


async def test_formatting_at_the_start_stays_on_its_words(tmp_path: Path) -> None:
    emoji = {
        "type": "custom_emoji",
        "offset": 0,
        "length": 2,
        "custom_emoji_id": "5249324237650414347",
    }
    bold = {"type": "bold", "offset": 3, "length": 12}
    db = await _db(tmp_path, PROD, entities=[emoji, bold])
    await asyncio.to_thread(_up, db)
    text, entities, _ = _screen(db)
    assert entities == [emoji, bold]
    units = text.encode("utf-16-le")
    assert units[6:30].decode("utf-16-le") == "Купить видео"
    body, kept = fill(text, load_entities(entities), {"bought": "1 240", "stock": "380"})
    assert [(e.offset, e.length) for e in kept] == [(0, 2), (3, 12)]
    assert body.startswith("🎬 Купить видео")


async def test_translations_as_plain_strings_and_other_languages(tmp_path: Path) -> None:
    manual = {"text": "Mein Text", "entities": [], "manual": True, "src": "someoldtext1"}
    texts = {"en": PROD_EN, "de": manual, "xx": "Unknown language"}
    db = await _db(tmp_path, PROD, texts=texts)
    await asyncio.to_thread(_up, db)
    _, _, after = _screen(db)
    assert after == {
        "en": PROD_EN + "\n\n" + MODULE.BLOCKS["en"],
        "de": {**manual, "text": "Mein Text\n\n" + MODULE.BLOCKS["de"]},  # a stale src stays stale
        "xx": "Unknown language",
    }


async def test_translations_stored_as_null_stay_null(tmp_path: Path) -> None:
    db = await _db(tmp_path, PROD)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE screens SET texts = 'null' WHERE \"key\" = 'videos_regular'")
    await asyncio.to_thread(_up, db)
    assert _screen(db) == (PROD + "\n\n" + MODULE.BLOCK, [], None)


async def test_a_text_with_the_placeholders_is_left_alone(tmp_path: Path) -> None:
    default = seed_data.SCREENS["videos_regular"]["text"]
    db = await _db(tmp_path, default, texts={"en": {"text": PROD_EN, "entities": []}})
    await asyncio.to_thread(_up, db)
    assert _screen(db) == (default, [], {"en": {"text": PROD_EN, "entities": []}})


async def test_a_translation_that_has_the_placeholders_is_left_alone(tmp_path: Path) -> None:
    shipped = catalog("en")["screens"]["videos_regular"]
    db = await _db(tmp_path, PROD, texts={"en": shipped})
    await asyncio.to_thread(_up, db)
    assert _screen(db)[2] == {"en": shipped}


async def test_running_it_again_changes_nothing(tmp_path: Path) -> None:
    db = await _db(tmp_path, PROD, texts=_prod_texts())
    await asyncio.to_thread(_up, db)
    once = _screen(db)
    with closing(sqlite3.connect(db)) as conn, conn:  # the migration body itself, run once more
        conn.execute("UPDATE alembic_version SET version_num = ?", (BEFORE,))
    await asyncio.to_thread(_up, db)
    assert _screen(db) == once


async def test_a_downgrade_takes_the_lines_away(tmp_path: Path) -> None:
    db = await _db(tmp_path, PROD, texts={**_prod_texts(), "de": "Text"})
    await asyncio.to_thread(_up, db)
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _screen(db) == (PROD, [], {**_prod_texts(), "de": "Text"})


async def test_a_downgrade_leaves_a_text_changed_after_it(tmp_path: Path) -> None:
    db = await _db(tmp_path, PROD)
    await asyncio.to_thread(_up, db)
    changed = PROD + "\n\n" + MODULE.BLOCK + "\nЕщё строка"
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("UPDATE screens SET text = ? WHERE \"key\" = 'videos_regular'", (changed,))
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _screen(db)[0] == changed


async def test_a_fresh_database_leaves_the_screen_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute("SELECT COUNT(*) FROM screens WHERE \"key\" = 'videos_regular'")
        assert found.fetchone() == (0,)


def test_the_production_text_shows_the_numbers_or_only_the_delivery() -> None:
    text = PROD + "\n\n" + MODULE.BLOCK
    assert fill(text, [], {"bought": "1 240", "stock": "380"})[0] == (
        PROD + "\n\nКупили за месяц: 1 240\nВ наличии: 380\nВыдача: сразу после успешной оплаты"
    )
    assert fill(text, [], {"bought": "", "stock": ""})[0] == (
        PROD + "\n\nВыдача: сразу после успешной оплаты"
    )
    assert fill(text, [], {"bought": "", "stock": "380"})[0] == (
        PROD + "\n\nВ наличии: 380\nВыдача: сразу после успешной оплаты"
    )
    bold = MessageEntity(type="bold", offset=utf16_len(PROD) + 2, length=15)  # «Купили за месяц»
    assert fill(text, [bold], {"bought": "", "stock": ""})[1] == []
