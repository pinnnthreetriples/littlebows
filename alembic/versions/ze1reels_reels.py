"""«Барабаны» (services/games/reels/): a game with prizes of its own.

ADDS the tables `reel_prizes` (with the prizes the game starts with) and `reel_spins`,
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

# kind, amount, symbol, length, rows, weight, paid_weight: as they were on 2026-12-22
FIELDS = ("kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")
PRIZES = (
    ("empty", 0, None, 3, 1, 53_800, 40_900),
    ("stars", 5, "horse", 3, 1, 13_000, 13_000),
    ("stars", 25, "horse", 4, 1, 4_000, 4_000),
    ("stars", 15, "key", 3, 1, 4_000, 8_000),
    ("stars", 50, "key", 4, 1, 500, 2_000),
    ("stars", 30, "bird", 3, 1, 1_000, 4_500),
    ("stars", 100, "bird", 4, 1, 0, 1_200),
    ("stars", 250, "seven", 3, 1, 0, 500),
    ("stars", 1_000, "seven", 4, 1, 0, 50),
    ("tries", 1, "rose", 3, 1, 9_000, 9_000),
    ("tries", 3, "rose", 4, 1, 0, 1_000),
    ("discount", 25, "fan", 3, 1, 6_000, 6_000),
    ("discount", 50, "fan", 4, 1, 500, 1_000),
    ("coupon", 20, "masks", 3, 1, 8_000, 8_000),
    ("videos", 1, "gramophone", 3, 1, 200, 800),
    ("videos", 5, "gramophone", 4, 1, 0, 40),
    ("videos", 10, "gramophone", 4, 2, 0, 10),
)


def upgrade() -> None:
    prizes = op.create_table(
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
    op.bulk_insert(prizes, [dict(zip(FIELDS, row, strict=True)) for row in PRIZES])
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
