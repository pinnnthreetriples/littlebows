"""A «Скидка» sector gives three chests with its percent off, here and now
(services/games/sale.py); the 24-hour coupon becomes a sector of its own (services/game_discount.py).

ADDS the table `sale_chests` (one row per offer, with what was bought) and the column `coupon`
(false) to `game_prizes` and `game_plays`. No data is changed or dropped: the sectors that give a
discount now give the chests, the plays already made keep what they gave.

The downgrade drops the table and the two columns.
"""

import sqlalchemy as sa
from alembic import op

revision = "zb8salechests"
down_revision = "zb9nojackpot"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("game_prizes", "game_plays"):
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("coupon", sa.Boolean(), server_default="0", nullable=False))
    op.create_table(
        "sale_chests",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("percent", sa.Integer(), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("unit", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=True),
        sa.Column("state", sa.String(length=8), nullable=False),
        sa.Column("chest", sa.Integer(), nullable=True),
        sa.Column("bought", sa.Integer(), server_default="0", nullable=False),
        sa.Column("paid", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("settled_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("play_id"),
    )
    op.create_index("ix_sale_chests_user_id", "sale_chests", ["user_id"])
    op.create_index("ix_sale_chests_state", "sale_chests", ["state"])
    op.create_index("ix_sale_chests_created_at", "sale_chests", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_sale_chests_created_at", table_name="sale_chests")
    op.drop_index("ix_sale_chests_state", table_name="sale_chests")
    op.drop_index("ix_sale_chests_user_id", table_name="sale_chests")
    op.drop_table("sale_chests")
    for table in ("game_plays", "game_prizes"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("coupon")
