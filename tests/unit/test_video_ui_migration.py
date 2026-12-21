"""zb3videoui removes the samples line from videos_regular (keeping UTF-16 entities aligned),
turns video_options 10,15,25 into 10,25, and makes «Своё количество» blue on game_discount."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.entities import utf16_len
from tests.unit.test_migrations import _migrate

BEFORE, THIS = "zb1economy", "zb3videoui"
SAMPLE_TEXT = (
    "🎬 Купить видео\n\n"
    "🛟В нашем архиве 5000+ уникальных видео.\n\n"
    "🎀Видеозаписей очень много — выпадает абсолютной рандом.\n\n"
    "🪩Пробники можете выиграть в игровой зоне\n\n"
    "Купили за месяц: {bought}\n"
    "В наличии: {stock}\n"
    "Выдача: сразу после успешной оплаты"
)


def _url(db: Path) -> str:
    return f"sqlite+aiosqlite:///{db}"


def _emoji(text: str, symbol: str, emoji_id: str) -> dict:
    at = text.index(symbol)
    return {
        "type": "custom_emoji",
        "offset": utf16_len(text[:at]),
        "length": utf16_len(symbol),
        "custom_emoji_id": emoji_id,
    }


def _slice(text: str, entity: dict) -> str:
    raw = text.encode("utf-16-le")
    start, length = entity["offset"], entity["length"]
    return raw[start * 2 : (start + length) * 2].decode("utf-16-le")


async def _prod_base(tmp_path: Path, options: str = "10,15,25") -> Path:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, _url(db), BEFORE)
    entities = [
        _emoji(SAMPLE_TEXT, "🛟", "101"),
        _emoji(SAMPLE_TEXT, "🎀", "102"),
        _emoji(SAMPLE_TEXT, "🪩", "103"),
        {
            "type": "bold",
            "offset": utf16_len(SAMPLE_TEXT[: SAMPLE_TEXT.index("Выдача")]),
            "length": utf16_len("Выдача"),
        },
    ]
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('videos_regular', 'Видео', ?, ?, '{}')",
            (SAMPLE_TEXT, json.dumps(entities)),
        )
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) '
            "VALUES ('game_discount', 'Скидка', 'x', '[]', '{}')"
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, style, visible, texts) "
            "VALUES ((SELECT id FROM screens WHERE \"key\" = 'game_discount'), 1, 0, "
            "'✍️ Своё количество', 'sys:video_custom', 'success', 1, '{}')"
        )
        conn.execute(
            "INSERT INTO settings (\"key\", value) VALUES ('video_options', ?)",
            (options,),
        )
    return db


async def test_upgrade_updates_screen_options_and_discount_button(tmp_path: Path) -> None:
    db = await _prod_base(tmp_path)
    await asyncio.to_thread(_migrate, _url(db), "head")
    with closing(sqlite3.connect(db)) as conn:
        text, raw_entities = conn.execute(
            "SELECT text, entities FROM screens WHERE \"key\" = 'videos_regular'"
        ).fetchone()
        options = conn.execute(
            "SELECT value FROM settings WHERE \"key\" = 'video_options'"
        ).fetchone()[0]
        style = conn.execute(
            "SELECT style FROM buttons WHERE action = 'sys:video_custom'"
        ).fetchone()[0]
    assert "Пробники можете выиграть в игровой зоне" not in text
    assert "\n\n\n" not in text
    entities = json.loads(raw_entities)
    assert [(e["type"], _slice(text, e)) for e in entities] == [
        ("custom_emoji", "🛟"),
        ("custom_emoji", "🎀"),
        ("bold", "Выдача"),
    ]
    assert options == "10,25"
    assert style == "primary"


async def test_upgrade_leaves_other_video_options_alone_and_downgrade_reverts(
    tmp_path: Path,
) -> None:
    db = await _prod_base(tmp_path, options="1,5")
    await asyncio.to_thread(_migrate, _url(db), THIS)
    with closing(sqlite3.connect(db)) as conn:
        assert (
            conn.execute("SELECT value FROM settings WHERE \"key\" = 'video_options'").fetchone()[0]
            == "1,5"
        )
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", _url(db))
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn:
        assert (
            conn.execute("SELECT style FROM buttons WHERE action = 'sys:video_custom'").fetchone()[
                0
            ]
            is None
        )
