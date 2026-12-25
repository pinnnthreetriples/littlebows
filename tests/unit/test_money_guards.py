"""The database itself refuses a balance below zero and the loss of a payment (db/guards.py)."""

import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

import pytest
from sqlalchemy.exc import IntegrityError

from shop_bot.db.migrate import upgrade
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests import db_template

BUYER, STRANGER = 1, 2
BALANCES = ("game_tries", "bonus_tries", "game_keys", "game_stars", "game_stars_out")
BELOW_ZERO = "a balance below zero"
OUT_ABOVE_ALL = "more stars to take out than stars"
# One row of the buyer's in each table of money.
OF_THE_BUYER = {
    "orders": "(user_id, product_name, price_cents, discount_cents, total_cents, status, content)"
    " VALUES (1, 'v', 100, 0, 100, 'delivered', '')",
    "invoices": "(user_id, kind, item, method, status, cents, stars)"
    " VALUES (1, 'video', 1, 'stars', 'delivered', 100, 50)",
    "payouts": "(user_id, amount, request_id) VALUES (1, 50, 'r')",
    "star_moves": "(user_id, amount, kind) VALUES (1, 50, 'topup')",
    "try_key_moves": "(user_id, what, amount, kind) VALUES (1, 'key', 1, 'deck')",
    "tariff_purchases": "(user_id, tariff_name, url, method, cents, stars)"
    " VALUES (1, 't', 'u', 'stars', 100, 50)",
}
MONEY = {
    **OF_THE_BUYER,
    "stars_payments": "(charge_id, payer_id, payload, currency, total_amount, status)"
    " VALUES ('ch', 1, 'inv-1', 'XTR', 50, 'credited')",
}


@pytest.fixture
def db(db_templates: tuple[Path, Path]) -> Iterator[sqlite3.Connection]:
    """The schema of the models with two people in it, foreign keys on as in production."""
    file = db_template.copy_of(db_templates[0])
    with closing(sqlite3.connect(file)) as conn:
        conn.execute("PRAGMA foreign_keys=ON")
        conn.executemany(
            "INSERT INTO users (id, first_name, blocked, luck_reminder, game_stars, game_stars_out)"
            " VALUES (?, 'a', 0, 1, 5, 5)",
            [(BUYER,), (STRANGER,)],
        )
        conn.commit()
        yield conn
    file.unlink()


def _refused(db: sqlite3.Connection, statement: str, message: str) -> None:
    """The statement fails with this message, and every row of the database stays as it was."""
    before = list(db.iterdump())
    with pytest.raises(sqlite3.IntegrityError, match=f"^{message}$") as refusal:
        db.execute(statement)
    assert refusal.value.sqlite_errorname == "SQLITE_CONSTRAINT_TRIGGER"
    assert list(db.iterdump()) == before


@pytest.mark.parametrize("column", BALANCES)
def test_a_balance_below_zero_is_refused(db: sqlite3.Connection, column: str) -> None:
    _refused(db, f"UPDATE users SET {column} = -1 WHERE id = 1", BELOW_ZERO)  # noqa: S608 - fixed names
    new_row = f"INSERT INTO users (id, first_name, blocked, {column}) VALUES (3, 'b', 0, -1)"  # noqa: S608 - fixed names
    _refused(db, new_row, BELOW_ZERO)


def test_more_stars_to_take_out_than_stars_are_refused(db: sqlite3.Connection) -> None:
    _refused(db, "UPDATE users SET game_stars_out = 6 WHERE id = 1", OUT_ABOVE_ALL)
    _refused(db, "UPDATE users SET game_stars = 4 WHERE id = 1", OUT_ABOVE_ALL)
    _refused(
        db,
        "INSERT INTO users (id, first_name, blocked, luck_reminder, game_stars, game_stars_out)"
        " VALUES (3, 'b', 0, 1, 1, 2)",
        OUT_ABOVE_ALL,
    )


def test_zero_and_all_the_stars_to_take_out_are_fine(db: sqlite3.Connection) -> None:
    for change in (
        "UPDATE users SET game_stars = 7, game_stars_out = 7 WHERE id = 1",
        "UPDATE users SET game_tries = 0, bonus_tries = 0, game_keys = 0, game_stars = 0,"
        " game_stars_out = 0 WHERE id = 1",
        "INSERT INTO users (id, first_name, blocked) VALUES (3, 'b', 0)",
    ):
        assert db.execute(change).rowcount == 1


@pytest.mark.parametrize("table", MONEY)
def test_a_row_of_money_is_never_deleted(db: sqlite3.Connection, table: str) -> None:
    db.execute(f"INSERT INTO {table} {MONEY[table]}")
    _refused(db, f"DELETE FROM {table}", f"{table} are never deleted")  # noqa: S608 - fixed names


@pytest.mark.parametrize("table", OF_THE_BUYER)
def test_a_person_with_a_row_of_money_is_not_deleted(db: sqlite3.Connection, table: str) -> None:
    db.execute(f"INSERT INTO {table} {MONEY[table]}")
    db.execute("INSERT INTO day_visits VALUES (1, '2026-12-23', 'bot', '2026-12-23 10:00:00')")
    _refused(db, "DELETE FROM users WHERE id = 1", f"{table} are never deleted")


def test_a_person_without_them_is_deleted_and_a_stars_payment_outlives_its_payer(
    db: sqlite3.Connection,
) -> None:
    """`stars_payments.payer_id` is no foreign key: nothing of the payment goes with the person."""
    db.execute(f"INSERT INTO orders {MONEY['orders']}")  # another person's
    db.execute(f"INSERT INTO stars_payments {MONEY['stars_payments'].replace('1, ', '2, ', 1)}")
    db.execute("DELETE FROM users WHERE id = 2")
    assert [row[0] for row in db.execute("SELECT id FROM users")] == [BUYER]
    assert db.execute("SELECT payer_id FROM stars_payments").fetchall() == [(STRANGER,)]


async def test_the_code_gets_an_integrity_error(uow: Uow) -> None:
    uow.add(User(id=BUYER, first_name="a", game_tries=1))
    await uow.commit()
    with pytest.raises(IntegrityError, match=BELOW_ZERO):
        await uow.users.add_tries(BUYER, -2, bonus=False, kind="admin")
    await uow.rollback()
    user = await uow.users.get(BUYER)
    assert user is not None and user.game_tries == 1


async def test_the_migrations_leave_the_triggers_of_the_models(
    tmp_path: Path, db_templates: tuple[Path, Path]
) -> None:
    migrated = tmp_path / "migrated.db"
    await upgrade(f"sqlite+aiosqlite:///{migrated.as_posix()}")

    def triggers(file: Path) -> dict[str, str]:
        with closing(sqlite3.connect(file)) as conn:
            return dict(conn.execute("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'"))

    assert triggers(migrated) == triggers(db_templates[0]), (
        "The migrated database and the models (db/guards.py) have different triggers. "
        "`batch_alter_table` rebuilds a table and its triggers silently disappear: create them "
        "again at the end of the migration that rebuilt the table, with a copy of their SQL as in "
        "alembic/versions/zh1moneyguards. If you changed db/guards.py itself, a new migration "
        "must drop the old triggers and create the new ones."
    )
