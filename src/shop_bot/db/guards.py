"""What the database itself refuses, whatever the code does: a balance below zero, and the loss of a
row that says what a person paid, won or was paid out.

Triggers, not CHECK or RESTRICT: those need a rebuild of `users`. SQLite fires the triggers of a
deletion for `ON DELETE CASCADE` too, so a person who has such a row cannot be deleted; it does not
fire them for a row that `INSERT OR REPLACE` replaces. None may name another table: a later rebuild
of that table would fail.

A migrated database gets them from alembic/versions/zh1moneyguards (`try_key_moves`: from
zn1trykeymoves), which keep their own copies: change them here together with a new migration.
`batch_alter_table` rebuilds a table without its triggers: such a migration creates them again at
its end (tests/unit/test_money_guards.py compares the two)."""

from sqlalchemy import DDL, MetaData, event

BALANCES = ("game_tries", "bonus_tries", "game_keys", "game_stars", "game_stars_out")
NEVER_DELETED = (
    "orders",
    "invoices",
    "stars_payments",
    "payouts",
    "star_moves",
    "tariff_purchases",
    "try_key_moves",
)
# Only the balance columns: any other change of a row works, even of one that is wrong already.
_WRITES = {"insert": "INSERT", "update": f"UPDATE OF {', '.join(BALANCES)}"}
_BELOW_ZERO = " OR ".join(f"NEW.{column} < 0" for column in BALANCES)


def _triggers() -> list[tuple[str, str]]:
    """(table, the SQL of its trigger)."""
    balances = [
        (
            "users",
            f"CREATE TRIGGER users_balance_{name} BEFORE {write} ON users BEGIN"
            f" SELECT RAISE(ABORT, 'a balance below zero') WHERE {_BELOW_ZERO};"
            " SELECT RAISE(ABORT, 'more stars to take out than stars')"
            " WHERE NEW.game_stars_out > NEW.game_stars; END",
        )
        for name, write in _WRITES.items()
    ]
    money = [
        (
            table,
            f"CREATE TRIGGER {table}_never_deleted BEFORE DELETE ON {table} BEGIN"
            f" SELECT RAISE(ABORT, '{table} are never deleted'); END",
        )
        for table in NEVER_DELETED
    ]
    return balances + money


def attach(metadata: MetaData) -> None:
    """`create_all` makes the triggers with their tables: the tests' databases have them too."""
    for table, sql in _triggers():
        event.listen(metadata.tables[table], "after_create", DDL(sql))
