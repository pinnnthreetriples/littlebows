"""The ledger of the players' keys and tries (`try_key_moves`).

ADDS the table, its index, the trigger that refuses to delete its rows (db/guards.py), and one
`opening` row for every balance above 0 of `users.game_keys`, `users.game_tries` and
`users.bonus_tries`, so a balance is the sum of its rows from the first day. No row that exists is
changed. The downgrade drops the trigger, the index and the table with its rows.
"""

import sqlalchemy as sa
from alembic import op

revision = "zn1trykeymoves"
down_revision = "zm1peekeditor"
branch_labels = None
depends_on = None

BALANCES = {"key": "game_keys", "bought": "game_tries", "bonus": "bonus_tries"}


def upgrade() -> None:
    op.create_table(
        "try_key_moves",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("what", sa.String(length=8), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("ref", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_try_key_moves_user_id_id", "try_key_moves", ["user_id", "id"])
    for what, column in BALANCES.items():
        op.execute(
            "INSERT INTO try_key_moves (user_id, what, amount, kind)"
            f" SELECT id, '{what}', {column}, 'opening' FROM users WHERE {column} > 0 ORDER BY id"  # noqa: S608 - fixed names
        )
    # Frozen copy of db/guards.py.
    op.execute(
        "CREATE TRIGGER try_key_moves_never_deleted BEFORE DELETE ON try_key_moves BEGIN"
        " SELECT RAISE(ABORT, 'try_key_moves are never deleted'); END"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS try_key_moves_never_deleted")
    op.drop_index("ix_try_key_moves_user_id_id", table_name="try_key_moves")
    op.drop_table("try_key_moves")
