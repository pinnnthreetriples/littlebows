"""How the wheel, «Сапёр» and the secret room drew, for the owner's statistics
(services/games/record.py).

ADDS ONLY: the tables `game_configs`, `play_draws` and `game_refusals`, and the columns `config_id`,
`limited` and `admin` of `room_spins`. No row that exists is changed: the plays and the spins made
before have no record of their odds, and the statistics leave them out. The columns are added in
place (the table is not rebuilt). The downgrade drops what this added.
"""

import sqlalchemy as sa
from alembic import op

revision = "zr1playdraws"
down_revision = "zq1giftstarsout"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "game_configs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("digest", sa.String(length=64), nullable=False),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("digest"),
    )
    op.create_table(
        "play_draws",
        sa.Column("play_id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("config_id", sa.Integer(), nullable=False),
        sa.Column("weights", sa.JSON(), nullable=False),
        sa.Column("admin", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("chosen_at", sa.DateTime(), nullable=True),
        sa.Column("late", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("hats", sa.String(length=8), nullable=True),
        sa.ForeignKeyConstraint(["config_id"], ["game_configs.id"]),
        sa.ForeignKeyConstraint(["play_id"], ["game_plays.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("play_id"),
    )
    op.create_table(
        "game_refusals",
        sa.Column("day", sa.String(length=10), nullable=False),
        sa.Column("game", sa.String(length=8), nullable=False),
        sa.Column("reason", sa.String(length=16), nullable=False),
        sa.Column("count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("day", "game", "reason"),
    )
    # by hand: alembic would rebuild the whole table for a column that references another one
    op.execute("ALTER TABLE room_spins ADD COLUMN config_id INTEGER REFERENCES game_configs (id)")
    for name in ("limited", "admin"):
        op.add_column(
            "room_spins", sa.Column(name, sa.Boolean(), server_default="0", nullable=False)
        )


def downgrade() -> None:
    with op.batch_alter_table("room_spins") as batch:
        for name in ("admin", "limited", "config_id"):
            batch.drop_column(name)
    op.drop_table("game_refusals")
    op.drop_table("play_draws")
    op.drop_table("game_configs")
