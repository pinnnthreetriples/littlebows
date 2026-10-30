import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from alembic import command
from alembic.config import Config

from shop_bot.db.migrate import ALEMBIC_INI, upgrade

BEFORE = "a4f19c7e2b60"
PROFILE = ["sys:orders", "sys:promo", "screen:main"]


def _config(url: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url)
    return config


async def _old_db(tmp_path: Path) -> tuple[Path, str]:
    db = tmp_path / "old.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(command.upgrade, _config(url), BEFORE)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.executemany(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, blocked)"
            " VALUES (?, '', ?, 0, 0)",
            [(1, 700), (2, 0), (3, 55)],
        )
        conn.execute(
            "INSERT INTO screens (id, key, title, text, entities) VALUES (7, 'profile', '', '', '[]')"
        )
        conn.executemany(
            "INSERT INTO buttons (screen_id, row, pos, text, action, visible) VALUES (7, ?, 0, 'b', ?, 1)",
            list(enumerate(PROFILE)),
        )
    return db, url


def _profile_actions(db: Path) -> list[str]:
    with closing(sqlite3.connect(db)) as conn:
        rows = conn.execute(
            "SELECT action FROM buttons WHERE screen_id = 7 ORDER BY row"
        ).fetchall()
    return [r[0] for r in rows]


async def test_existing_balances_get_an_opening_op(tmp_path: Path) -> None:
    db, url = await _old_db(tmp_path)
    await upgrade(url)
    await upgrade(url)  # a second run changes nothing
    with closing(sqlite3.connect(db)) as conn:
        ops = conn.execute(
            "SELECT user_id, delta_cents, balance_after_cents, kind, note, created_at"
            " FROM balance_ops ORDER BY user_id"
        ).fetchall()
        totals = conn.execute(
            "SELECT u.id FROM users u WHERE u.balance_cents != "
            "COALESCE((SELECT SUM(delta_cents) FROM balance_ops WHERE user_id = u.id), 0)"
        ).fetchall()
    assert [o[:5] for o in ops] == [
        (1, 700, 700, "other", "Начальный остаток"),
        (3, 55, 55, "other", "Начальный остаток"),
    ]
    assert ops[0][5] is not None
    assert totals == []  # the journal reconciles for everybody, including the user with 0


async def test_history_button_and_screen_are_added(tmp_path: Path) -> None:
    db, url = await _old_db(tmp_path)
    await upgrade(url)
    # Head also has the languages migration, which puts «🌐 Язык» above «Назад».
    assert _profile_actions(db) == [
        "sys:orders",
        "sys:balance_history",
        "sys:promo",
        "sys:language",
        "screen:main",
    ]
    with closing(sqlite3.connect(db)) as conn:
        actions = conn.execute(
            "SELECT b.action FROM buttons b JOIN screens s ON s.id = b.screen_id"
            " WHERE s.key = 'balance_history' ORDER BY b.row"
        ).fetchall()
    assert [a[0] for a in actions] == ["slot:balance_pages", "sys:profile"]


async def test_downgrade_removes_the_journal_screen_and_button(tmp_path: Path) -> None:
    db, url = await _old_db(tmp_path)
    await upgrade(url)
    await asyncio.to_thread(command.downgrade, _config(url), BEFORE)
    assert _profile_actions(db) == PROFILE
    with closing(sqlite3.connect(db)) as conn:
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        screens = conn.execute("SELECT 1 FROM screens WHERE key = 'balance_history'").fetchall()
        balances = conn.execute("SELECT id, balance_cents FROM users ORDER BY id").fetchall()
        rows = conn.execute("SELECT row FROM buttons WHERE screen_id = 7 ORDER BY row").fetchall()
    assert "balance_ops" not in tables and screens == []
    assert balances == [(1, 700), (2, 0), (3, 55)]
    assert [r[0] for r in rows] == [0, 1, 2]
    await upgrade(url)  # and it goes up again
    assert _profile_actions(db)[1] == "sys:balance_history"
