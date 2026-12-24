"""«Барабаны» (services/games/reels/): a game with prizes of its own.

ADDS the tables `reel_prizes` (with the prizes the game starts with), `reel_spins`, `reel_configs`
and `reel_refusals`,
and the row «Барабаны» of `games`. The players do not see it: its switch `reels_enabled` is off and
no list of the shared pool's games shows it. No data is changed or dropped. The downgrade drops the
tables, and the row too unless somebody has played: its plays stay in `game_plays` like any other
game's and name it.
"""

import sqlalchemy as sa
from alembic import op

revision = "ze1reels"
down_revision = "zm1peekeditor"
branch_labels = None
depends_on = None

# kind, amount, symbol, length, rows, weight, paid_weight: as they were on 2026-12-22
FIELDS = ("kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")
PRIZES = (
    ("empty", 0, None, 3, 1, 53_800, 40_900),
    ("stars", 5, "s1", 3, 1, 13_000, 13_000),
    ("stars", 25, "s1", 4, 1, 4_000, 4_000),
    ("stars", 15, "s2", 3, 1, 4_000, 8_000),
    ("stars", 50, "s2", 4, 1, 500, 2_000),
    ("stars", 30, "s3", 3, 1, 1_000, 4_500),
    ("stars", 100, "s3", 4, 1, 0, 1_200),
    ("stars", 250, "s4", 3, 1, 0, 500),
    ("stars", 1_000, "s4", 4, 1, 0, 50),
    ("tries", 1, "s5", 3, 1, 9_000, 9_000),
    ("tries", 3, "s5", 4, 1, 0, 1_000),
    ("discount", 25, "s6", 3, 1, 6_000, 6_000),
    ("discount", 50, "s6", 4, 1, 500, 1_000),
    ("coupon", 20, "s7", 3, 1, 8_000, 8_000),
    ("videos", 1, "s8", 3, 1, 200, 800),
    ("videos", 5, "s8", 4, 1, 0, 40),
    ("videos", 10, "s8", 4, 2, 0, 10),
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
        "reel_configs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("digest", sa.String(length=64), nullable=False),
        sa.Column("price", sa.Integer(), nullable=False),
        sa.Column("key_stars", sa.Float(), nullable=False),
        sa.Column("prizes", sa.JSON(), nullable=False),
        sa.Column("settings", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("digest"),
    )
    op.create_table(
        "reel_refusals",
        sa.Column("day", sa.String(length=10), nullable=False),
        sa.Column("reason", sa.String(length=16), nullable=False),
        sa.Column("count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("day", "reason"),
    )
    op.create_table(
        "reel_spins",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("source", sa.String(length=8), nullable=False),
        sa.Column("prize_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("amount", sa.Integer(), server_default="0", nullable=False),
        sa.Column("cost", sa.Integer(), server_default="0", nullable=False),
        sa.Column("burned", sa.Integer(), server_default="0", nullable=False),
        sa.Column("late", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("config_id", sa.Integer(), nullable=True),
        sa.Column("shut", sa.JSON(), server_default="{}", nullable=False),
        sa.Column("admin", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("offers", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("round_of", sa.Integer(), nullable=True),
        sa.Column("gears", sa.Integer(), server_default="0", nullable=False),
        sa.Column("added", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("grid", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.ForeignKeyConstraint(["config_id"], ["reel_configs.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("play_id"),
        sa.UniqueConstraint("round_of"),
    )
    op.create_index("ix_reel_spins_created", "reel_spins", ["created_at"])
    op.create_index(
        "ix_reel_spins_fund", "reel_spins", ["source", "admin", "kind", "amount", "cost"]
    )
    op.create_index("ix_reel_spins_user_id", "reel_spins", ["user_id"])
    op.execute(
        "INSERT INTO games (kind, title, enabled, sort) SELECT 'reels', 'Барабаны', 0, 4 "
        "WHERE NOT EXISTS (SELECT 1 FROM games WHERE kind = 'reels')"
    )


def downgrade() -> None:
    op.drop_table("reel_spins")
    op.drop_table("reel_refusals")
    op.drop_table("reel_configs")
    op.drop_table("reel_prizes")
    op.execute(
        "DELETE FROM games WHERE kind = 'reels' "
        "AND NOT EXISTS (SELECT 1 FROM game_plays WHERE game_plays.game_id = games.id)"
    )
