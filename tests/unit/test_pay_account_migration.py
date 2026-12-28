"""zu1payaccount on the databases it meets: an empty one, the shop's own as it was, and one where the owner
has rewritten and moved about his payment screen."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command

from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.services.seed import seed
from shop_bot.services.seed_data import SCREENS
from tests.unit.test_heleket_button_migration import _config

BEFORE, REVISION = "zu1chesttaken", "zu1payaccount"
OURS = ("pay_tries", "pay_account")
SCREEN = (
    "SELECT id, title, text, texts, photo_file_id, media_caption_above FROM screens WHERE key = ?"
)
BUTTONS = "SELECT row, pos, text, action, style, icon_emoji_id, visible, texts FROM buttons WHERE screen_id = ?"


async def _go(db: Path, revision: str, how=command.upgrade) -> None:
    await asyncio.to_thread(how, _config(f"sqlite+aiosqlite:///{db.as_posix()}"), revision)


async def _start(db: Path) -> None:
    """The start of the bot after the migrations."""
    engine = make_engine(f"sqlite+aiosqlite:///{db.as_posix()}")
    async with make_sessionmaker(engine)() as session:
        await seed(session)
    await engine.dispose()


def _screen(db: Path, key: str) -> tuple[tuple, list[tuple]] | None:
    with closing(sqlite3.connect(db)) as conn:
        found = conn.execute(SCREEN, (key,)).fetchone()
        if found is None:
            return None
        rows = conn.execute(f"{BUTTONS} ORDER BY row, pos", (found[0],)).fetchall()
        return found[1:], rows


def _seeded(key: str) -> list[tuple]:
    return [
        (r, p, b["text"], b["action"], b["style"], b.get("icon"), 1)
        for r, row in enumerate(SCREENS[key]["rows"])
        for p, b in enumerate(row)
    ]


@pytest.fixture
async def shop(tmp_path: Path) -> Path:
    """A database of the version before, with the screens the bot had."""
    db = tmp_path / "bot.db"
    await _go(db, BEFORE)
    await _start(db)
    with closing(sqlite3.connect(db)) as conn, conn:
        for key in OURS:
            [found] = conn.execute("SELECT id FROM screens WHERE key = ?", (key,)).fetchone()
            conn.execute("DELETE FROM buttons WHERE screen_id = ?", (found,))
            conn.execute("DELETE FROM screens WHERE id = ?", (found,))
        conn.execute(
            "INSERT INTO users (id, first_name, blocked, game_tries, game_stars) VALUES (7, 'A', 0, 4, 9)"
        )
    return db


async def test_an_empty_database_gets_both_screens_from_the_start_up(tmp_path: Path) -> None:
    db = tmp_path / "bot.db"
    await _go(db, "head")
    assert [_screen(db, key) for key in OURS] == [None, None]
    await _start(db)
    for key in OURS:
        found = _screen(db, key)
        assert found is not None and [row[:7] for row in found[1]] == _seeded(key)


async def test_the_shop_s_own_screen_becomes_the_default_one(shop: Path) -> None:
    pay = _screen(shop, "pay")
    await _go(shop, REVISION)
    await _start(shop)
    made, untouched = _screen(shop, "pay_tries"), _screen(shop, "pay")
    assert made is not None and pay is not None and untouched == pay
    assert (made[0][0], made[0][1]) == ("Оплата попыток", SCREENS["pay_tries"]["text"])
    assert [row[:7] for row in made[1]] == _seeded("pay_tries")
    assert all('"en"' in row[7] for row in made[1] if "CryptoBot" not in row[2])  # every language
    with closing(sqlite3.connect(shop)) as conn:
        kept = "SELECT game_tries, game_stars, account_tries, account_stars FROM users WHERE id = 7"
        assert conn.execute(kept).fetchone() == (4, 9, 0, 0)


async def test_what_the_owner_changed_is_kept_on_both(shop: Path) -> None:
    """His words, picture and link; Telegram Stars and CryptoBot side by side in one row, the promo
    code's button hidden."""
    with closing(sqlite3.connect(shop)) as conn, conn:
        [pay_id] = conn.execute("SELECT id FROM screens WHERE key = 'pay'").fetchone()
        conn.execute(
            "UPDATE screens SET text = 'Платим', photo_file_id = 'AgAC', media_caption_above = 1 WHERE id = ?",
            (pay_id,),
        )
        moves = [
            ("UPDATE buttons SET text = 'Звёзды' WHERE screen_id = ? AND action = 'sys:pay_stars'"),
            (
                "UPDATE buttons SET row = 0, pos = 1, style = 'danger' "
                "WHERE screen_id = ? AND action = 'sys:pay_crypto'"
            ),
            ("UPDATE buttons SET visible = 0 WHERE screen_id = ? AND action = 'sys:promo_enter'"),
            (
                "INSERT INTO buttons (screen_id, row, pos, text, action, visible) "
                "VALUES (?, 9, 0, 'Помощь', 'https://t.me/x', 1)"
            ),
        ]
        for sql in moves:
            conn.execute(sql, (pay_id,))
    pay = _screen(shop, "pay")
    await _go(shop, REVISION)
    await _start(shop)
    made = _screen(shop, "pay_tries")
    assert made is not None and pay is not None and _screen(shop, "pay") == pay
    assert made[0][1:] == pay[0][1:]
    top = [(row[0], row[1], row[2], row[3], row[4]) for row in made[1][:3]]
    assert top == [
        (0, 0, "💰 Оплатить со счёта", "sys:pay_account", "success"),
        (1, 0, "💲 Оплатить CryptoBot", "sys:pay_crypto", "danger"),
        (1, 1, "Звёзды", "sys:pay_stars", "success"),
    ]
    below = [(row[0] - 1, *row[1:]) for row in made[1][3:]]
    assert below == [row for row in pay[1] if row[3] not in ("sys:pay_stars", "sys:pay_crypto")]


async def test_a_shop_without_a_way_to_pay_still_gets_the_account_on_top(shop: Path) -> None:
    with closing(sqlite3.connect(shop)) as conn, conn:
        conn.execute("DELETE FROM buttons WHERE action IN ('sys:pay_stars', 'sys:pay_crypto')")
    await _go(shop, REVISION)
    made = _screen(shop, "pay_tries")
    assert made is not None and made[1][0][:4] == (
        *(0, 0),
        *("💰 Оплатить со счёта", "sys:pay_account"),
    )


async def test_it_goes_back_and_comes_again(shop: Path) -> None:
    pay = _screen(shop, "pay")
    await _go(shop, REVISION)
    await _start(shop)
    first = _screen(shop, "pay_tries")
    await _go(shop, BEFORE, command.downgrade)
    assert [_screen(shop, key) for key in OURS] == [None, None] and _screen(shop, "pay") == pay
    await _go(shop, REVISION)
    await _start(shop)
    assert _screen(shop, "pay_tries") == first and _screen(shop, "pay") == pay
