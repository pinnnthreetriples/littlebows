"""The newbie's three chests (services/games/chests.py).

ADDS the table `newbie_chests`: one row per scenario video that was given as three closed chests,
with the newbie's choice. No data is changed or dropped.

The downgrade drops the table.
"""

from alembic import op
import sqlalchemy as sa

revision = "y1newbiechests"
down_revision = "y4typograph"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "newbie_chests",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(length=8), nullable=True),
        sa.Column("chest", sa.Integer(), nullable=True),
        sa.Column("paid", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("settled_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("play_id"),
    )
    op.create_index("ix_newbie_chests_user_id", "newbie_chests", ["user_id"])
    op.create_index("ix_newbie_chests_created_at", "newbie_chests", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_newbie_chests_created_at", table_name="newbie_chests")
    op.drop_index("ix_newbie_chests_user_id", table_name="newbie_chests")
    op.drop_table("newbie_chests")
