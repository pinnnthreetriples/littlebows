"""The main menu's machine-made translations get the Russian icon and plain words; an owner's edit
(of the Russian label or of a translation) stays as it is, up and down."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.i18n import LANGS, source_hash

BEFORE, REVISION = "x5sitefunnel", "x5menulabels"
FILE = ALEMBIC_INI.parent / "alembic" / "versions" / "x5menulabels_menu_label_translations.py"
GAMES = {"en": "Play area", "de": "🎰 Spielbereich", "es": "La zona de Juegos"}
FOLDER = {"en": "Directory", "tr": "dizin", "ar": "‮أضف مسارا…"}
PLANS = {"en": "Prices ", "it": "LISTINI"}
LANGUAGE = {"en": "Language -", "de": "---", "fr": "anglaise", "nl": "Language"}
MINE = {"text": "👑 Pricing", "manual": True, "src": source_hash("👑 Тарифы")}
KEYS = [
    ("🎰 Игровая зона", "sys:games", GAMES),
    ("📁 Папка", "sys:archive", FOLDER),
    ("👑 Тарифы", "sys:full_access", {**PLANS, "en": MINE}),  # the owner wrote their own
    ("🌐 Языки", "sys:language", LANGUAGE),  # the owner renamed the Russian label
]


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


def _labels(db: Path) -> dict[str, dict]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT b.text, b.texts FROM buttons b JOIN screens s ON s.id = b.screen_id "
            "WHERE s.key = 'main'"
        ).fetchall()
    return {text: json.loads(texts) for text, texts in rows}


def _shown(entry: object) -> str:
    return entry["text"] if isinstance(entry, dict) else str(entry)


async def _at_before(tmp_path: Path) -> tuple[Path, str]:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens WHERE key = 'main'")
        screen = conn.execute(
            "INSERT INTO screens (key, title, text, entities) VALUES ('main', '', '', '[]')"
        ).lastrowid
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible, texts) "
            "VALUES (?, ?, 0, ?, ?, 1, ?)",
            [(screen, n, text, action, json.dumps(t)) for n, (text, action, t) in enumerate(KEYS)],
        )
    return db, url


async def test_machine_labels_get_the_icon_and_plain_words_and_come_back(tmp_path: Path) -> None:
    db, url = await _at_before(tmp_path)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)
    await asyncio.to_thread(command.upgrade, _config(url), REVISION)  # nothing more to do
    labels = _labels(db)
    games = {lang: _shown(v) for lang, v in labels["🎰 Игровая зона"].items()}
    assert games == {"en": "🎰 Game zone", "de": "🎰 Spielbereich", "es": "🎰 Zona de juegos"}
    folder = {lang: _shown(v) for lang, v in labels["📁 Папка"].items()}
    assert folder == {"en": "📁 Folder", "tr": "📁 Klasör", "ar": "📁 مجلد"}
    assert labels["📁 Папка"]["en"]["manual"] is True  # «Перевести всё заново» keeps it
    assert labels["📁 Папка"]["en"]["src"] == source_hash("📁 Папка")
    assert labels["👑 Тарифы"] == {"en": MINE, "it": labels["👑 Тарифы"]["it"]}
    assert _shown(labels["👑 Тарифы"]["it"]) == "👑 Tariffe"
    assert labels["🌐 Языки"] == LANGUAGE

    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert _labels(db) == {text: t for text, _, t in KEYS}


def test_every_new_label_starts_with_the_russian_icon() -> None:
    spec = importlib.util.spec_from_file_location("x5menulabels", FILE)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    for russian, langs in migration.LABELS.items():
        assert migration._hash(russian) == source_hash(russian)
        icon, _, _ = russian.partition(" ")
        for lang, (old, new) in langs.items():
            assert lang in LANGS and old != new
            words = new.removeprefix(f"{icon} ")
            assert words != new and words == words.strip(), (lang, new)
            assert not words[0].islower(), (lang, new)  # sentence case, not «folder»
            assert not words.isupper(), (lang, new)  # nor «LISTINI»
