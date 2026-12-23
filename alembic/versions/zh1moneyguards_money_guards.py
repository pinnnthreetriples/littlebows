"""The database refuses a balance below zero and the deletion of a payment (db/guards.py).

ADDS triggers only: on `users` (a balance below zero, more stars to take out than stars) and on the six
tables of money (no row is ever deleted, also not together with its person). No row is changed and none
is checked: a row that breaks a rule already does not stop this migration. It stays as it is, its other
columns can be changed, and its balances only to right ones. The downgrade drops the triggers.
"""

from alembic import op

revision = "zh1moneyguards"
down_revision = "zg1adminalerts"
branch_labels = None
depends_on = None

# Frozen copy of db/guards.py.
BALANCES = ("game_tries", "bonus_tries", "game_keys", "game_stars", "game_stars_out")
NEVER_DELETED = (
    "orders",
    "invoices",
    "stars_payments",
    "payouts",
    "star_moves",
    "tariff_purchases",
)
WRITES = {"insert": "INSERT", "update": f"UPDATE OF {', '.join(BALANCES)}"}


def upgrade() -> None:
    below_zero = " OR ".join(f"NEW.{column} < 0" for column in BALANCES)
    for name, write in WRITES.items():
        op.execute(
            f"CREATE TRIGGER users_balance_{name} BEFORE {write} ON users BEGIN"
            f" SELECT RAISE(ABORT, 'a balance below zero') WHERE {below_zero};"
            " SELECT RAISE(ABORT, 'more stars to take out than stars')"
            " WHERE NEW.game_stars_out > NEW.game_stars; END"
        )
    for table in NEVER_DELETED:
        op.execute(
            f"CREATE TRIGGER {table}_never_deleted BEFORE DELETE ON {table} BEGIN"
            f" SELECT RAISE(ABORT, '{table} are never deleted'); END"
        )


def downgrade() -> None:
    # IF EXISTS: the downgrade of a later migration may have rebuilt a table without them.
    for name in WRITES:
        op.execute(f"DROP TRIGGER IF EXISTS users_balance_{name}")
    for table in NEVER_DELETED:
        op.execute(f"DROP TRIGGER IF EXISTS {table}_never_deleted")
