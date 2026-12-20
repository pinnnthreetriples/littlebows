"""Adds `user_signals` table for hashed Mini App IP/device antifraud matching."""

import sqlalchemy as sa
from alembic import op

revision = "zb2antifraud"
down_revision = "zadiscorddrop"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_signals",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("ip_hash", sa.String(length=32), nullable=False),
        sa.Column("ua_hash", sa.String(length=32), nullable=False),
        sa.Column("seen_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "ip_hash", "ua_hash", name="uq_user_signals_triple"),
    )
    op.create_index("ix_user_signals_user_id", "user_signals", ["user_id"])
    op.create_index("ix_user_signals_ip", "user_signals", ["ip_hash"])
    op.create_index("ix_user_signals_ua", "user_signals", ["ua_hash"])


def downgrade() -> None:
    op.drop_index("ix_user_signals_ua", table_name="user_signals")
    op.drop_index("ix_user_signals_ip", table_name="user_signals")
    op.drop_index("ix_user_signals_user_id", table_name="user_signals")
    op.drop_table("user_signals")
