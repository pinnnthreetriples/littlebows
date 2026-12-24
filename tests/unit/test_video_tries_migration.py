"""zn1videotries: the chests get the price and the payment in tries, the offers made before keep what
was paid in stars; the downgrade takes the new columns away."""

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI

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
    old = {table: _columns(db, table) for table in ("newbie_chests", "sale_chests")}
    with closing(sqlite3.connect(db)) as conn:
        conn.execute(
            "INSERT INTO newbie_chests (play_id, user_id, price, paid, created_at) VALUES (1, 2, 120, 1, '2026-12-24')"
        )
        conn.commit()
    await asyncio.to_thread(command.upgrade, config, THIS)
    added = {"price_tries", "paid_tries", "paid_bought"}
    assert _columns(db, "newbie_chests") - old["newbie_chests"] == added
    assert _columns(db, "sale_chests") - old["sale_chests"] == added | {"unit_tries"}
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute(
            "SELECT price, paid, price_tries, paid_tries, paid_bought FROM newbie_chests"
        ).fetchone()
    assert row == (120, 1, None, 0, 0)
    await asyncio.to_thread(command.downgrade, config, BEFORE)
    assert {table: _columns(db, table) for table in old} == old
