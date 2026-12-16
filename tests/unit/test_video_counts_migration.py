"""u8videocounts: the three lines in the text of «videos_regular», only over the old default."""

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

BEFORE, REVISION = "u7scenarios", "u8videocounts"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "u8videocounts_video_counts.py"


def _module() -> ModuleType:
    spec = importlib.util.spec_from_file_location("video_counts_migration", MIGRATION)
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


def _screen(db: Path) -> tuple[str, dict]:
    with closing(sqlite3.connect(db)) as conn:
        text, texts = conn.execute(
            "SELECT text, texts FROM screens WHERE \"key\" = 'videos_regular'"
        ).fetchone()
    return text, json.loads(texts)


async def _old_db(
    tmp_path: Path, text: str = MODULE.OLD, texts: dict | None = None, entities: str = "[]"
) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) VALUES'
            " ('videos_regular', 'Видео: обычное', ?, ?, ?)",
            (text, entities, json.dumps(texts or {})),
        )
    return db


def test_the_new_text_is_the_seed_one_and_the_old_translations_are_the_shipped_ones() -> None:
    # y4typograph then made the last line «Выбери количество:»
    assert seed_data.SCREENS["videos_regular"]["text"] == MODULE.NEW.replace("Выберите", "Выбери")
    for lang, old in MODULE.OLD_TRANSLATIONS.items():
        new = catalog(lang)["screens"]["videos_regular"]
        assert new != old and "{bought}" in new and "{stock}" in new, lang


async def test_an_untouched_text_gets_the_lines_and_loses_its_stale_translations(
    tmp_path: Path,
) -> None:
    mine = {"text": "My own words", "entities": [], "manual": True, "src": "x"}
    old_en = {"text": MODULE.OLD_TRANSLATIONS["en"], "entities": []}
    db = await _old_db(tmp_path, texts={"en": old_en, "de": mine})
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _screen(db) == (MODULE.NEW, {"de": mine})


async def test_a_text_the_owner_edited_stays(tmp_path: Path) -> None:
    texts = {"en": {"text": MODULE.OLD_TRANSLATIONS["en"], "entities": []}}
    db = await _old_db(tmp_path, text="Мой каталог", texts=texts)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _screen(db) == ("Мой каталог", texts)


async def test_a_text_the_owner_formatted_stays(tmp_path: Path) -> None:
    db = await _old_db(tmp_path, entities='[{"type": "bold", "offset": 0, "length": 3}]')
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    assert _screen(db)[0] == MODULE.OLD


async def test_a_downgrade_puts_the_old_text_back(tmp_path: Path) -> None:
    db = await _old_db(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    seeded = {"en": {"text": catalog("en")["screens"]["videos_regular"], "entities": []}}
    with closing(sqlite3.connect(db)) as conn, conn:  # what the start-up seed fills in
        conn.execute(
            "UPDATE screens SET texts = ? WHERE \"key\" = 'videos_regular'", (json.dumps(seeded),)
        )
    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _screen(db) == (MODULE.OLD, {})  # no translation with {bought} is left behind
    assert MODULE.NEW_TRANSLATIONS == {
        lang: catalog(lang)["screens"]["videos_regular"] for lang in MODULE.NEW_TRANSLATIONS
    }


async def test_a_fresh_database_leaves_the_screen_to_the_seed(tmp_path: Path) -> None:
    db = tmp_path / "fresh.db"
    await asyncio.to_thread(_migrate, _url(db), REVISION)
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute("SELECT COUNT(*) FROM screens WHERE \"key\" = 'videos_regular'")
        assert found.fetchone() == (0,)
