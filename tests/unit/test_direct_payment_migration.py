"""The migration to direct payment: invoices appear, the top-up screens and settings go away, and
nothing of the balance is touched."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from tests.unit.test_migrations import _migrate

BEFORE = "e1b7d4a9c352"
REVISION = "f4c1a8d6b207"
OLD_TEXT = (
    "🎰 Испытай удачу\n\n"
    "Колесо фортуны, кости и сапёр. Первая попытка в каждой игре — бесплатно, "
    "дальше выбирайте ставку: чем выше, тем ценнее призы."
)
GONE = (
    "video_confirm",
    "video_invoice",
    "topup",
    "topup_amount",
    "topup_invoice",
    "topup_expired",
    "topup_cancelled",
    "topup_limit",
    "topup_limit_expiring",
    "balance_history",
)


def _old_db(db: Path, games_text: str = OLD_TEXT) -> None:
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM buttons")  # the earlier migrations' rows, as on a seeded db
        conn.execute("DELETE FROM screens")
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, debt_cents, blocked)"
            " VALUES (1, 'a', 700, 0, 0)"
        )
        conn.execute(
            "INSERT INTO topups (id, user_id, method, amount_cents, status)"
            " VALUES (1, 1, 'stars', 1000, 'paid')"
        )
        conn.execute(
            "INSERT INTO balance_ops (user_id, delta_cents, balance_after_cents, kind)"
            " VALUES (1, 700, 700, 'topup')"
        )
        screens = [(1, "profile", "P"), (2, "games", games_text)]
        screens += [(10 + n, key, "x") for n, key in enumerate(GONE)]
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities, texts)"
            ' VALUES (?, ?, \'\', ?, \'[]\', \'{"de": {"text": "alt", "entities": []}}\')',
            screens,
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (?, ?, 0, 'b', ?, 1)",
            [
                (1, 0, "sys:orders"),
                (1, 1, "sys:balance_history"),
                (1, 2, "sys:my_videos"),
                (1, 3, "sys:topup"),
                (1, 4, "screen:main"),
                (10, 0, "sys:video_stars"),
                (2, 0, "slot:amounts"),
                (2, 1, "sys:games"),
            ],
        )
        conn.executemany(
            "INSERT INTO settings (key, value) VALUES (?, 'x')",
            [
                ("topup_min_usd",),
                ("topup_amounts",),
                ("star_price_usd",),
                ("label_profile_balance",),
                ("label_profile_balance_entities",),
                ("label_profile_balance@en",),
                ("video_price_cents",),
            ],
        )


def _scalar(db: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(sql).fetchall()


async def test_the_removed_screens_buttons_and_settings_go_and_the_balance_stays(
    tmp_path: Path,
) -> None:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    _old_db(db)
    await asyncio.to_thread(_migrate, url, REVISION)
    await asyncio.to_thread(_migrate, url, REVISION)  # a second run changes nothing
    keys = {row[0] for row in _scalar(db, "SELECT key FROM screens")}
    assert keys == {"profile", "games"}
    actions = _scalar(db, "SELECT row, action FROM buttons WHERE screen_id = 1 ORDER BY row")
    assert actions == [(0, "sys:orders"), (1, "sys:my_videos"), (2, "screen:main")]
    assert _scalar(db, "SELECT row, action FROM buttons WHERE screen_id = 2") == [(0, "sys:games")]
    assert _scalar(db, "SELECT COUNT(*) FROM buttons WHERE screen_id >= 10") == [(0,)]
    assert _scalar(db, "SELECT key FROM settings") == [("video_price_cents",)]
    # Nothing of the balance is deleted: a later migration drops it.
    assert _scalar(db, "SELECT balance_cents FROM users") == [(700,)]
    assert _scalar(db, "SELECT COUNT(*) FROM topups") == [(1,)]
    assert _scalar(db, "SELECT COUNT(*) FROM balance_ops") == [(1,)]
    assert _scalar(db, "SELECT COUNT(*) FROM invoices") == [(0,)]
    assert "invoice_id" in {r[1] for r in _scalar(db, "PRAGMA table_info('stars_payments')")}


async def test_the_games_text_is_reworded_only_when_the_owner_did_not_change_it(
    tmp_path: Path,
) -> None:
    default, mine = tmp_path / "default.db", tmp_path / "mine.db"
    for db, text in ((default, OLD_TEXT), (mine, "мой текст про игры")):
        url = f"sqlite+aiosqlite:///{db}"
        await asyncio.to_thread(_migrate, url, BEFORE)
        _old_db(db, text)
        await asyncio.to_thread(_migrate, url, REVISION)
    changed = _scalar(default, "SELECT text, texts FROM screens WHERE key = 'games'")
    assert changed[0][0].endswith("бесплатная попытка, а призы — видео из архива.")
    assert changed[0][1] == "{}"  # the old translation of the old text goes
    kept = _scalar(mine, "SELECT text, texts FROM screens WHERE key = 'games'")
    assert kept[0][0] == "мой текст про игры" and "alt" in kept[0][1]


async def test_downgrade_drops_the_invoices_and_goes_up_again(tmp_path: Path) -> None:
    db, url = tmp_path / "prod.db", f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}"
    await asyncio.to_thread(_migrate, url, REVISION)
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    tables = {r[0] for r in _scalar(db, "SELECT name FROM sqlite_master WHERE type='table'")}
    assert "invoices" not in tables
    assert "invoice_id" not in {r[1] for r in _scalar(db, "PRAGMA table_info('stars_payments')")}
    await asyncio.to_thread(_migrate, url, REVISION)
    assert _scalar(db, "SELECT COUNT(*) FROM invoices") == [(0,)]
