"""«Барабаны» (services/games/reels/): a game with prizes of its own.

ADDS the tables `reel_prizes` (empty: the owner has not approved the prizes yet) and `reel_spins`,
and the row «Барабаны» of `games`. The players do not see it: its switch `reels_enabled` is off and
no list of the shared pool's games shows it. No data is changed or dropped. The downgrade drops the
tables and the row.
"""

import sqlalchemy as sa
from alembic import op

revision = "ze1reels"
down_revision = "zd1gifts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "reel_prizes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("amount", sa.Integer(), server_default="0", nullable=False),
        sa.Column("symbol", sa.String(length=16), nullable=True),
        sa.Column("length", sa.Integer(), server_default="3", nullable=False),
        sa.Column("rows", sa.Integer(), server_default="1", nullable=False),
        sa.Column("weight", sa.Integer(), server_default="0", nullable=False),
        sa.Column("paid_weight", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "reel_spins",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("prize_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("amount", sa.Integer(), server_default="0", nullable=False),
        sa.Column("cost", sa.Integer(), server_default="0", nullable=False),
        sa.Column("burned", sa.Integer(), server_default="0", nullable=False),
        sa.Column("grid", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("play_id"),
    )
    op.create_index("ix_reel_spins_created", "reel_spins", ["created_at"])
    op.create_index("ix_reel_spins_user_id", "reel_spins", ["user_id"])
    op.execute(
        "INSERT INTO games (kind, title, enabled, sort) SELECT 'reels', 'Барабаны', 0, 4 "
        "WHERE NOT EXISTS (SELECT 1 FROM games WHERE kind = 'reels')"
    )


def downgrade() -> None:
    op.drop_table("reel_spins")
    op.drop_table("reel_prizes")
    op.execute("DELETE FROM games WHERE kind = 'reels'")
