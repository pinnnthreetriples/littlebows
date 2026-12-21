"""The jackpot is gone: its tables `jackpots` and `jackpot_hits`, the column `game_plays.jackpot`
and its settings go. THIS MIGRATION DROPS DATA; on production the jackpot was never turned on, so
the tables are empty. The downgrade brings the empty tables and the column back."""

import sqlalchemy as sa
from alembic import op

revision = "zb9nojackpot"
down_revision = "zb8room8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("jackpot")
    op.drop_index("ix_jackpot_hits_created_at", table_name="jackpot_hits")
    op.drop_table("jackpot_hits")
    op.drop_table("jackpots")
    op.execute(sa.text("DELETE FROM settings WHERE key LIKE 'jackpot\\_%' ESCAPE '\\'"))


def downgrade() -> None:
    op.create_table(
        "jackpots",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("pool", sa.Integer(), server_default="0", nullable=False),
        sa.Column("reserve", sa.Integer(), server_default="0", nullable=False),
        sa.Column("seeded", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "jackpot_hits",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("play_id", sa.Integer(), nullable=True),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_jackpot_hits_created_at", "jackpot_hits", ["created_at"])
    op.add_column(
        "game_plays", sa.Column("jackpot", sa.Integer(), server_default="0", nullable=False)
    )
