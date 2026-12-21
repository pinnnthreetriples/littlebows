"""zb4movedvideo: «Аккаунт с сайта перенесён» calls to a free video in place of the web version,
where nobody has touched the default; the owner's own translations stay; the downgrade reverts."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zb3videoui", "zb4movedvideo"
HEAD = "✅ Аккаунт с сайта перенесён в Telegram: покупки, попытки и призы теперь здесь.\n\n"
OLD = HEAD + "Чтобы продолжить в браузере, открой веб-версию кнопкой ниже — ссылка одноразовая."
NEW = HEAD + "🎬 Видео можно получить бесплатно — жми кнопку ниже."
OWN = {"text": "mine", "entities": [], "manual": True, "src": "x"}


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


async def _base(tmp_path: Path, text: str = OLD) -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    texts = {"en": {"text": "shipped", "entities": []}, "de": OWN}
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('web_moved', 'w', ?, '[]', ?)",
            (text, json.dumps(texts)),
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, style, visible, texts) "
            "VALUES ((SELECT id FROM screens WHERE \"key\" = 'web_moved'), 0, 0, "
            "'Открыть', 'slot:web_open', NULL, 1, ?)",
            (json.dumps({"en": "Open"}),),
        )
    return db


def _state(db: Path) -> tuple:
    with closing(sqlite3.connect(db)) as conn:
        text, texts = conn.execute(
            "SELECT text, texts FROM screens WHERE \"key\" = 'web_moved'"
        ).fetchone()
        button = conn.execute(
            "SELECT text, action, style, texts FROM buttons "
            "WHERE screen_id = (SELECT id FROM screens WHERE \"key\" = 'web_moved')"
        ).fetchone()
    return text, json.loads(texts), button


async def test_upgrade_puts_the_free_video_and_downgrade_puts_the_site_back(
    tmp_path: Path,
) -> None:
    db = await _base(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), THIS)
    text, texts, button = _state(db)
    assert text == NEW
    assert texts == {"de": OWN}  # the shipped translation goes, the seed puts in the new one
    assert button == ("🎁 Получить видео бесплатно", "sys:samples", "success", "{}")
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    text, _, button = _state(db)
    assert text == OLD
    assert button[:3] == ("Открыть", "slot:web_open", None)


async def test_the_owners_own_text_stays(tmp_path: Path) -> None:
    db = await _base(tmp_path, text="Мой текст")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    text, texts, _ = _state(db)
    assert text == "Мой текст"
    assert "en" in texts
