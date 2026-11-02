import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from shop_bot.db.migrate import upgrade
from shop_bot.services.entities import utf16_len
from tests.unit.test_migrations import _migrate

BEFORE = "f1c6a8d3b905"
OLD = "🎁 Скидка 50% на первую покупку!"
GERMAN = "🎁 50 % Rabatt auf Ihren ersten Kauf!"


async def test_fifty_percent_in_notification_screens_becomes_the_placeholder(
    tmp_path: Path,
) -> None:
    db = tmp_path / "prod.db"
    await asyncio.to_thread(_migrate, f"sqlite+aiosqlite:///{db}", BEFORE)
    bold = {"type": "bold", "offset": utf16_len(OLD[: OLD.index("первую")]), "length": 6}
    texts = {"de": {"text": GERMAN, "entities": []}}
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (\"key\", title, text, entities, texts) VALUES (?, '', ?, ?, ?)",
            ("notice:ab12", OLD, json.dumps([bold]), json.dumps(texts)),
        )
        conn.execute(
            'INSERT INTO screens ("key", title, text, entities, texts) VALUES '
            "('start', '', ?, '[]', '{}')",
            (OLD,),
        )
        conn.execute(
            "INSERT INTO auto_notices (title, enabled, screen_key, delay_minutes, audience,"
            " stop_on, promo_kind, promo_value, promo_hours, promo_prefix, timer, code_line,"
            " timer_line, expired_line, used_line, line_entities, fast_first, fast_last, sort)"
            " VALUES ('t', 1, 'notice:ab12', 30, 'new', '[]', 'percent', 20, 24, 'NEW', 1,"
            " 'c', 't', 'e', 'u', '{}', 10, 10, 0)"
        )
    await upgrade(f"sqlite+aiosqlite:///{db}")
    with closing(sqlite3.connect(db)) as conn:
        text, entities, own = conn.execute(
            "SELECT text, entities, texts FROM screens WHERE \"key\" = 'notice:ab12'"
        ).fetchone()
        (other,) = conn.execute("SELECT text FROM screens WHERE \"key\" = 'start'").fetchone()
    assert text == "🎁 Скидка {discount} на первую покупку!"
    (moved,) = json.loads(entities)
    assert text.encode("utf-16-le")[moved["offset"] * 2 :].decode("utf-16-le").startswith("первую")
    assert json.loads(own)["de"]["text"] == "🎁 {discount} Rabatt auf Ihren ersten Kauf!"
    assert other == OLD  # a screen that is not a notification is left alone
