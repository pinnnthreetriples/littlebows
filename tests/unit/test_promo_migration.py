"""The migration to the new promo codes: what it converts, what it deletes, what it adds."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE = "a9d3e7b1c405"
REVISION = "b6e2c9a4d718"
OLD_TEXT = (
    "🎁 Специально для вас — скидка {discount} на первую покупку!\n\n"
    "Нажмите на промокод ниже, чтобы скопировать, и вставьте его в "
    "«Профиль → 🎟 Активация промокода» перед оплатой."
)
NOTICE = (
    "INSERT INTO auto_notices (title, enabled, screen_key, delay_minutes, audience, stop_on,"
    " promo_kind, promo_value, promo_hours, promo_prefix, timer, code_line, timer_line,"
    " expired_line, used_line, line_entities, fast_first, fast_last, sort)"
    " VALUES (?, 1, ?, 30, 'new', '[]', ?, 20, 24, 'NEW', 1, 'c', 't', 'e', 'u', '{}', 10, 10, 0)"
)
PROMO = (
    "INSERT INTO promo_codes (id, code, kind, value, expires_at, max_uses, uses, active, owner_id)"
    " VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)"
)
BUTTON = (
    "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (?, ?, 0, ?, ?, 1)"
)


def _old_shop(db: Path) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")
        conn.execute("DELETE FROM screens")
        conn.execute("INSERT INTO users (id, first_name, blocked) VALUES (1, 'u', 0)")
        conn.executemany(
            PROMO,
            [
                (1, "HAND", "percent", 30, "2026-12-31 00:00:00", 10, 4, None),
                (2, "NEWAB12", "percent", 50, "2026-12-31 15:30:00", 1, 0, 1),
                (3, "DOLLARS", "fixed", 5, None, None, 2, None),
                (4, "FOREVER", "percent", 10, None, None, 0, None),
            ],
        )
        conn.execute(NOTICE, ("percent rule", "notice:a", "percent"))
        conn.execute(NOTICE, ("dollar rule", "notice:b", "fixed"))
        conn.execute(
            "INSERT INTO notice_sends (notice_id, user_id, status, promo_id, shown) VALUES (2, 1, 'done', 3, '')"
        )
        screens = [
            (1, "pay", "Оплата", "[]"),
            (2, "promo", "Активация", "[]"),
            (3, "profile", "Профиль", "[]"),
            (4, "notice:a", OLD_TEXT, "[]"),
            (5, "notice:b", "Мой текст про скидку", "[]"),
        ]
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities, texts)"
            " VALUES (?, ?, '', ?, ?, '{}')",
            screens,
        )
        conn.executemany(
            BUTTON,
            [
                (1, 0, "⭐", "sys:pay_stars"),
                (1, 1, "💲", "sys:pay_crypto"),
                (1, 2, "Назад", "sys:pay_back"),
                (2, 0, "Назад", "sys:profile"),
                (3, 0, "Заказы", "sys:orders"),
                (3, 1, "🎟 Активация промокода", "sys:promo"),
                (3, 2, "Назад", "screen:main"),
                (4, 0, "🎟 Ввести промокод", "sys:promo"),
                (5, 0, "Моя кнопка", "sys:promo"),
            ],
        )
        conn.executemany(
            "INSERT INTO settings (key, value) VALUES (?, 'x')",
            [
                ("promo_enabled",),
                ("label_promo",),
                ("label_promo_entities",),
                ("label_promo@de",),
                ("video_price_cents",),
            ],
        )


def _rows(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def _migrated(tmp_path: Path) -> Path:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_shop(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    return db


async def test_percent_codes_are_converted_and_dollar_codes_deleted(tmp_path: Path) -> None:
    db = await _migrated(tmp_path)
    columns = {row[1] for row in _rows(db, "PRAGMA table_info(promo_codes)")}
    assert {"percent", "scopes", "per_user", "created_at"} <= columns
    assert not {"kind", "value"} & columns
    codes = _rows(
        db,
        "SELECT code, percent, scopes, per_user, max_uses, uses, expires_at, owner_id"
        " FROM promo_codes ORDER BY id",
    )
    scopes = json.dumps(["video", "full_access", "game_tries"])
    assert [(c[0], c[1], c[3], c[4], c[5], c[7]) for c in codes] == [
        ("HAND", 30, 1, 10, 4, None),
        ("NEWAB12", 50, 1, 1, 0, 1),
        ("FOREVER", 10, 1, None, 0, None),
    ]
    assert all(json.loads(c[2]) == json.loads(scopes) for c in codes)
    # A code made by hand lasted its whole last day (Moscow); a personal one ended to the minute.
    assert codes[0][6].startswith("2026-12-31 20:59:59")
    assert codes[1][6].startswith("2026-12-31 12:30:00")
    assert codes[2][6] is None
    assert _rows(db, "SELECT promo_id FROM notice_sends") == [(None,)]
    assert _rows(db, "SELECT COUNT(*) FROM promo_uses") == [(0,)]


async def test_the_rule_that_gave_dollar_codes_is_switched_off(tmp_path: Path) -> None:
    db = await _migrated(tmp_path)
    assert "promo_kind" not in {row[1] for row in _rows(db, "PRAGMA table_info(auto_notices)")}
    assert _rows(db, "SELECT title, enabled, promo_value FROM auto_notices ORDER BY id") == [
        ("percent rule", 1, 20),
        ("dollar rule", 0, 0),
    ]


async def test_notifications_point_to_the_payment_screen_and_the_videos(tmp_path: Path) -> None:
    db = await _migrated(tmp_path)
    ((text, texts),) = _rows(db, "SELECT text, texts FROM screens WHERE key = 'notice:a'")
    assert "«🏷 Ввести промокод» и вставьте его." in text and "Профиль →" not in text
    assert json.loads(texts)["de"]["text"].startswith("🎁 Nur für Sie")
    assert _rows(db, "SELECT text FROM screens WHERE key = 'notice:b'") == [
        ("Мой текст про скидку",)
    ]
    assert _rows(
        db, "SELECT text, action FROM buttons WHERE screen_id IN (4, 5) ORDER BY screen_id"
    ) == [
        ("🎬 Купить видео", "sys:videos"),
        ("Моя кнопка", "sys:videos"),  # a label the owner wrote is kept
    ]


async def test_the_old_promo_screen_and_its_button_go_and_the_payment_screen_gets_new_ones(
    tmp_path: Path,
) -> None:
    db = await _migrated(tmp_path)
    assert _rows(db, "SELECT key FROM screens WHERE key = 'promo'") == []
    assert _rows(db, "SELECT row, action FROM buttons WHERE screen_id = 3 ORDER BY row") == [
        (0, "sys:orders"),
        (1, "screen:main"),
    ]
    pay = _rows(db, "SELECT row, action, style FROM buttons WHERE screen_id = 1 ORDER BY row")
    assert pay == [
        (0, "sys:pay_stars", None),
        (1, "sys:pay_crypto", None),
        (2, "sys:pay_free", "success"),
        (3, "sys:promo_enter", None),
        (4, "sys:promo_clear", None),
        (5, "sys:pay_back", None),
    ]
    assert _rows(db, "SELECT key FROM settings") == [("video_price_cents",)]


async def test_downgrade_and_upgrade_again(tmp_path: Path) -> None:
    db = await _migrated(tmp_path)
    url = f"sqlite+aiosqlite:///{db}"
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    tables = {r[0] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}
    assert "promo_uses" not in tables
    assert {"kind", "value"} <= {r[1] for r in _rows(db, "PRAGMA table_info(promo_codes)")}
    await asyncio.to_thread(_migrate, url, REVISION)
    assert _rows(db, "SELECT COUNT(*) FROM promo_codes") == [(3,)]
