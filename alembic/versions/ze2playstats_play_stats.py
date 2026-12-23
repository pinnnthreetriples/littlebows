"""What the owner's statistics keep of every play (db/models/play_stats.py).

ADDS six tables: `game_configs`, `play_stats`, `room_stats`, `game_keys`, `game_refusals`,
`game_events`. No data is changed or dropped. The downgrade drops them.
"""

import sqlalchemy as sa
from alembic import op

revision = "ze2playstats"
down_revision = "zf1adminjournal"
branch_labels = None
depends_on = None

NOW = sa.text("(CURRENT_TIMESTAMP)")


def _user() -> list:
    return [
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    ]


def upgrade() -> None:
    op.create_table(
        "game_configs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("digest", sa.String(length=64), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=NOW, nullable=False),
        sa.UniqueConstraint("digest"),
    )
    op.create_table(
        "play_stats",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("config_id", sa.Integer(), nullable=False),
        sa.Column("weights", sa.JSON(), nullable=False),
        sa.Column("cost", sa.Integer(), server_default="0", nullable=False),
        sa.Column("admin", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("chosen_at", sa.DateTime(), nullable=True),
        sa.Column("late", sa.Boolean(), nullable=True),
        sa.Column("hats", sa.String(length=9), nullable=True),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["config_id"], ["game_configs.id"]),
        sa.PrimaryKeyConstraint("play_id"),
    )
    op.create_index("ix_play_stats_config_id", "play_stats", ["config_id"])
    op.create_table(
        "room_stats",
        sa.Column("spin_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("config_id", sa.Integer(), nullable=False),
        sa.Column("limited", sa.Boolean(), nullable=False),
        sa.Column("admin", sa.Boolean(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["spin_id"], ["room_spins.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["config_id"], ["game_configs.id"]),
        sa.PrimaryKeyConstraint("spin_id"),
    )
    op.create_index("ix_room_stats_config_id", "room_stats", ["config_id"])
    op.create_table(
        "game_keys",
        sa.Column("id", sa.Integer(), primary_key=True),
        *_user(),
        sa.Column("play_id", sa.Integer(), nullable=True),
        sa.Column("spin_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=NOW, nullable=False),
    )
    op.create_index("ix_game_keys_user_spin", "game_keys", ["user_id", "spin_id"])
    op.create_index("ix_game_keys_play_id", "game_keys", ["play_id"])
    op.create_index("ix_game_keys_spin_id", "game_keys", ["spin_id"])
    op.create_table(
        "game_refusals",
        sa.Column("id", sa.Integer(), primary_key=True),
        *_user(),
        sa.Column("game", sa.String(length=8), nullable=False),
        sa.Column("reason", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=NOW, nullable=False),
    )
    op.create_index("ix_game_refusals_created", "game_refusals", ["created_at"])
    op.create_index("ix_game_refusals_user_id", "game_refusals", ["user_id"])
    op.create_table(
        "game_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        *_user(),
        sa.Column("name", sa.String(length=24), nullable=False),
        sa.Column("props", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_game_events_created", "game_events", ["created_at"])
    op.create_index("ix_game_events_user_id", "game_events", ["user_id"])
    op.create_table(
        "shop_log",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True
        ),
        sa.Column("admin_id", sa.BigInteger(), nullable=True),
        sa.Column("kind", sa.String(length=12), nullable=False),
        sa.Column("value", sa.Integer(), nullable=True),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=NOW, nullable=False),
    )
    op.create_index("ix_shop_log_kind_created", "shop_log", ["kind", "created_at"])
    op.create_index("ix_shop_log_user_id", "shop_log", ["user_id"])
    op.add_column("invoices", sa.Column("origin", sa.String(length=16), nullable=True))


def downgrade() -> None:
    op.drop_column("invoices", "origin")
    for table in (
        "shop_log",
        "game_events",
        "game_refusals",
        "game_keys",
        "room_stats",
        "play_stats",
        "game_configs",
    ):
        op.drop_table(table)
