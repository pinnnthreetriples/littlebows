import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade
from shop_bot.services.seed_data import BACK_ICON, SCREENS
from tests.unit.test_migrations import _migrate

BEFORE = "b9e4c2a7d153"
MIGRATION = ALEMBIC_INI.parent / "alembic" / "versions" / "d4a8c6e2f913_editable_invoice_screens.py"
NEW = {"topup_expired", "topup_cancelled", "topup_limit", "topup_limit_expiring"}
BUTTONS = "SELECT row, pos, text, action, style, icon_emoji_id FROM buttons WHERE screen_id = ?"


def _seeded(key: str) -> list[tuple]:
    return [
        (r, p, b["text"], b["action"], b["style"], b.get("icon"))
        for r, row in enumerate(SCREENS[key]["rows"])
        for p, b in enumerate(row)
    ]


def _screens(db: Path) -> dict[str, tuple]:
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute('SELECT id, "key", title, text, photo_file_id FROM screens')
        return {
            key: (
                title,
                text,
                photo,
                conn.execute(f"{BUTTONS} ORDER BY row, pos", (sid,)).fetchall(),
            )
            for sid, key, title, text, photo in found.fetchall()
        }


def test_migration_holds_the_same_screens_as_the_seed() -> None:
    spec = importlib.util.spec_from_file_location("invoice_screens_migration", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert [tuple(b) for b in module.INVOICE_BUTTONS] == _seeded("topup_invoice")
    frozen = {s["key"]: s for s in module.SCREENS}
    assert frozen.keys() == NEW
    for key, screen in frozen.items():
        assert (screen["title"], screen["text"]) == (SCREENS[key]["title"], SCREENS[key]["text"])
        assert [tuple(b) for b in screen["buttons"]] == _seeded(key)


async def test_production_keeps_its_rows_and_its_button_looks(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("DELETE FROM screens")  # the earlier migrations' rows, as on a seeded db
        conn.executemany(
            "INSERT INTO screens (id, key, title, text, entities, photo_file_id) "
            "VALUES (?, ?, ?, ?, '[]', ?)",
            [
                (50, "main", "Главное меню", "привет", None),
                (51, "topup_invoice", "Счёт на оплату", "мой текст", "ph"),
                (52, "topup_expired", "Свой экран", "свой текст", None),
            ],
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
            "VALUES (51, 0, 0, 'Мой канал', 'url:https://t.me/x', 1)"
        )
        conn.executemany(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            [
                ("look_style:pay_go", ""),
                ("look_style:pay_check", "danger"),
                ("look_icon:pay_back", ""),
            ],
        )
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    screens = _screens(db)

    title, text, photo, buttons = screens["topup_invoice"]
    assert (title, text, photo) == ("Счёт на оплату", "мой текст", "ph")
    assert buttons == [
        (0, 0, "💳 Перейти к оплате", "sys:pay_go", None, None),  # the admin made it plain
        (1, 0, "🔄 Проверить оплату", "sys:check_topup", "danger", None),
        (2, 0, "⬅️ Другой способ", "sys:topup", "danger", None),  # the admin removed the icon
        (3, 0, "Мой канал", "url:https://t.me/x", None, None),  # still under the bot's buttons
    ]
    assert screens["topup_expired"] == ("Свой экран", "свой текст", None, [])  # kept as it was
    title, text, photo, buttons = screens["topup_cancelled"]
    assert (title, photo) == ("Счёт: отменён", "ph")  # the invoice's photo, as before
    assert buttons == [
        (0, 0, "🔁 Создать новый счёт", "sys:topup_again", "success", None),
        (1, 0, "⬅️ Другой способ", "sys:topup", "danger", None),
    ]
    assert screens["topup_limit"][3][:2] == _seeded("topup_limit")[:2]

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    left = _screens(db)
    assert not NEW & set(left)
    assert left["topup_invoice"][3] == [(3, 0, "Мой канал", "url:https://t.me/x", None, None)]


async def test_fresh_database_gets_invoice_buttons_and_leaves_screens_to_the_seed(
    tmp_path: Path,
) -> None:
    db = tmp_path / "fresh.db"
    await upgrade(f"sqlite+aiosqlite:///{db}")
    screens = _screens(db)
    assert screens["topup_invoice"][3] == _seeded("topup_invoice")
    assert screens["topup_invoice"][3][2][5] == BACK_ICON
    assert not NEW & set(screens)
