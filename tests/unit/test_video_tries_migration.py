"""zn1videotries: the chests get the price and the payment in tries, the offers made before keep what
was paid in stars; a move of the wallet names its request; the profile sells tries. The downgrade
takes all of it away."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services import seed_data

BEFORE, THIS = "zm1peekeditor", "zn1videotries"


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _columns(db: Path, table: str) -> set[str]:
    with closing(sqlite3.connect(db)) as conn:
        return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}


async def test_the_columns_come_and_go_and_an_old_offer_stays(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    tables = ("newbie_chests", "sale_chests", "star_moves")
    old = {table: _columns(db, table) for table in tables}
    with closing(sqlite3.connect(db)) as conn:
        conn.execute(
            "INSERT INTO newbie_chests (play_id, user_id, price, paid, created_at) VALUES (1, 2, 120, 1, '2026-12-24')"
        )
        for amount in (60, 40):  # the moves made before it have no request: they do not clash
            conn.execute(
                "INSERT INTO star_moves (user_id, amount, kind) VALUES (2, ?, 'streak')", (amount,)
            )
        conn.commit()
    await asyncio.to_thread(command.upgrade, config, THIS)
    added = {"price_tries", "paid_tries", "paid_bought"}
    assert _columns(db, "newbie_chests") - old["newbie_chests"] == added
    assert _columns(db, "sale_chests") - old["sale_chests"] == added | {"unit_tries"}
    assert _columns(db, "star_moves") - old["star_moves"] == {"request_id"}
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute(
            "SELECT price, paid, price_tries, paid_tries, paid_bought FROM newbie_chests"
        ).fetchone()
        paid = "INSERT INTO star_moves (user_id, amount, kind, request_id) VALUES (2, -25, 'tries', 'r1')"
        conn.execute(paid)
        with pytest.raises(sqlite3.IntegrityError, match="request_id"):
            conn.execute(paid)
        conn.rollback()
    assert row == (120, 1, None, 0, 0)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert {table: _columns(db, table) for table in old} == old


def _profile(db: Path) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            "SELECT buttons.row, buttons.pos, buttons.text, buttons.action, buttons.style "
            "FROM buttons JOIN screens ON screens.id = buttons.screen_id "
            "WHERE screens.\"key\" = 'luck_profile' ORDER BY buttons.row, buttons.pos"
        ).fetchall()


async def test_the_profile_gets_the_tries_button_as_the_seed_has_it(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, "z2oneoff")
    with closing(sqlite3.connect(db)) as conn, conn:  # a seeded base: the next one makes the screen
        conn.execute(
            "INSERT INTO screens (\"key\", title, text, entities, texts) VALUES ('main', 'Главное', 'x', '[]', '{}')"
        )
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    before = _profile(db)
    await asyncio.to_thread(command.upgrade, config, THIS)
    seed = seed_data.SCREENS["luck_profile"]["rows"]
    # zx1playicon (a later revision) renames «Играть»; this revision still has the old label
    assert _profile(db) == [
        (r, p, b["text"].replace("🎡 Играть", "▶️ Играть"), b["action"], b["style"])
        for r, row in enumerate(seed)
        for p, b in enumerate(row)
    ]
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert _profile(db) == before


async def test_a_profile_that_sells_tries_already_is_left_alone(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    config = _config(db)
    await asyncio.to_thread(command.upgrade, config, BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO screens (\"key\", title, text, entities, texts) VALUES ('luck_profile', 'x', 'x', '[]', '{}')"
        )
        conn.execute(
            "INSERT INTO buttons (screen_id, row, pos, text, texts, action, visible) "
            "SELECT id, 0, 0, 'Мои попытки', '{}', 'sys:tries', 1 FROM screens WHERE \"key\" = 'luck_profile'"
        )
    before = _profile(db)
    await asyncio.to_thread(command.upgrade, config, THIS)
    assert _profile(db) == before
