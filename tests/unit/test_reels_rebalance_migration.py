"""zv1reelsrebalance: existing databases at the ze1reels defaults move to the rebalanced prize table
(10 stars replacing 15 stars) and reels_fund_pct = 65%, while owner customizations stay untouched."""

import asyncio
import importlib.util
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI
from shop_bot.services.seed_reels import FIELDS, PRIZES

BEFORE, THIS = "zu1payaccount", "zv1reelsrebalance"
_MOD_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "zv1reelsrebalance_reels_economy_rebalance.py"
)
_SPEC = importlib.util.spec_from_file_location("zv1reelsrebalance", _MOD_PATH)
assert _SPEC is not None and _SPEC.loader is not None
_MIG = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MIG)


def _config(db: Path) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db}")
    return config


def _prizes(db: Path) -> list[tuple]:
    with closing(sqlite3.connect(db)) as conn:
        return conn.execute(
            f"SELECT {', '.join(FIELDS)} FROM reel_prizes ORDER BY id"  # noqa: S608 - fixed names
        ).fetchall()


def _fund_pct(db: Path) -> str | None:
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute("SELECT value FROM settings WHERE key = 'reels_fund_pct'").fetchone()
        return row[0] if row else None


async def test_upgrade_updates_default_table_and_fund_pct_and_downgrades_cleanly(
    tmp_path: Path,
) -> None:
    db = tmp_path / "bot.db"
    await asyncio.to_thread(command.upgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO settings (key, value) VALUES ('reels_fund_pct', '50')")
    assert _prizes(db) == list(_MIG.OLD_PRIZES)

    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    assert _prizes(db) == list(PRIZES)
    assert _fund_pct(db) == "65"

    # Re-running upgrade from head (and after downgrade) is idempotent
    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    assert _prizes(db) == list(PRIZES)
    assert _fund_pct(db) == "65"

    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _prizes(db) == list(_MIG.OLD_PRIZES)
    assert _fund_pct(db) == "50"


async def test_upgrade_and_downgrade_leave_customized_table_and_setting_untouched(
    tmp_path: Path,
) -> None:
    db = tmp_path / "custom.db"
    await asyncio.to_thread(command.upgrade, _config(db), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute("INSERT INTO settings (key, value) VALUES ('reels_fund_pct', '40')")
        conn.execute("UPDATE reel_prizes SET weight = 12345 WHERE kind = 'stars' AND amount = 5")
    custom_prizes = _prizes(db)

    await asyncio.to_thread(command.upgrade, _config(db), THIS)
    assert _prizes(db) == custom_prizes
    assert _fund_pct(db) == "40"

    await asyncio.to_thread(command.downgrade, _config(db), BEFORE)
    assert _prizes(db) == custom_prizes
    assert _fund_pct(db) == "40"
