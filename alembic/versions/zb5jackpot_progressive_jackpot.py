"""The progressive jackpot of the paid plays: its one-row state `jackpots`, its wins
`jackpot_hits`, and what a play won of it (`game_plays.jackpot`). Nothing is rewritten."""

import sqlalchemy as sa
from alembic import op

revision = "zb5jackpot"
down_revision = "zb4movedvideo"
branch_labels = None
depends_on = None


def upgrade() -> None:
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
    # a plain ADD COLUMN: SQLite takes a NOT NULL column with a default without copying the table
    op.add_column(
        "game_plays", sa.Column("jackpot", sa.Integer(), server_default="0", nullable=False)
    )


def downgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("jackpot")
    op.drop_index("ix_jackpot_hits_created_at", table_name="jackpot_hits")
    op.drop_table("jackpot_hits")
    op.drop_table("jackpots")
