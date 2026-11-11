"""Support screen upgrades preserve the owner's text, translations and button design."""

import asyncio
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_support import SUPPORT_SCREENS
from tests.unit.test_migrations import _migrate


@pytest.mark.parametrize("custom", [False, True])
async def test_support_screen_migration_preserves_customizations(
    tmp_path: Path, custom: bool
) -> None:
    db = tmp_path / "screens.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "s1supportcore")
    old = "Отправь вопрос, фото или видео одним сообщением. /cancel — отмена."
    translations = {
        "en": {
            "text": "Send your question, photo or video in one message. /cancel to cancel.",
            "entities": [],
        },
        "de": {"text": "Mein eigener Text", "entities": [], "manual": True},
    }
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) VALUES (?, ?, ?, ?, ?)',
            (
                "support",
                "Моё название",
                "Мой текст" if custom else old,
                "[]",
                json.dumps(translations),
            ),
        )
        sid = conn.execute('SELECT id FROM screens WHERE "key" = "support"').fetchone()[0]
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, style, visible, texts) "
            "VALUES (?, 0, 0, ?, ?, ?, 1, ?)",
            (sid, "Моя кнопка", "screen:main", "primary", '{"de":"Meine Taste"}'),
        )
    await asyncio.to_thread(_migrate, url, "s2supportscreen")
    await asyncio.to_thread(_migrate, url, "s2supportscreen")
    with closing(sqlite3.connect(db)) as conn:
        title, text, raw = conn.execute(
            'SELECT title, text, texts FROM screens WHERE "key" = "support"'
        ).fetchone()
        assert title == "Моё название"
        assert text == ("Мой текст" if custom else SUPPORT_SCREENS["support"]["text"])
        saved = json.loads(raw)
        assert saved["de"]["text"] == "Mein eigener Text"
        assert ("en" in saved) == custom
        name, style, raw = conn.execute(
            'SELECT text, style, texts FROM buttons WHERE screen_id=? AND action="screen:main"',
            (sid,),
        ).fetchone()
        assert (name, style, json.loads(raw)["de"]) == ("Моя кнопка", "primary", "Meine Taste")
        actions = conn.execute("SELECT action FROM buttons WHERE screen_id=?", (sid,)).fetchall()
        assert len(actions) == len(set(actions))
        assert ("sys:support_write",) in actions
        assert {key for (key,) in conn.execute('SELECT "key" FROM screens')} >= set(SUPPORT_SCREENS)


def test_support_screen_migration_freezes_current_seed() -> None:
    path = ALEMBIC_INI.parent / "alembic/versions/s2supportscreen_support_screens.py"
    spec = importlib.util.spec_from_file_location("support_screen_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.SCREENS == SUPPORT_SCREENS
