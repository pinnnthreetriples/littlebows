"""The weekly corrections of the paid wheel: their log `payout_corrections`. Nothing is rewritten."""

import sqlalchemy as sa
from alembic import op

revision = "zb6stoploss"
down_revision = "zb5jackpot"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "payout_corrections",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("plays", sa.Integer(), nullable=False),
        sa.Column("spent", sa.Integer(), nullable=False),
        sa.Column("paid_out", sa.Integer(), nullable=False),
        sa.Column("target", sa.Float(), nullable=False),
        sa.Column("factor", sa.Float(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_payout_corrections_created_at", "payout_corrections", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_payout_corrections_created_at", table_name="payout_corrections")
    op.drop_table("payout_corrections")
