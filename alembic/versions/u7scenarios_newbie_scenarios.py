"""Newbies' scenarios: the first plays of a new player go by a fixed list and end with a video.

ADDS ONLY. Two tables (`newbie_scenarios`, `newbie_runs`), a column on `game_plays`
(`scenario_run_id`: the run a play was a step of) and one on `video_starter_slots` (`gift`: the
🎁 mark). Three scenarios (А and Б on, В off) and, in the wheel and the mines of a base that has
them, a prize of +1 try and one of +3 tries of weight 1 (a game that has such a prize keeps it).
Nothing that exists is changed. The downgrade drops what this added.
"""

from alembic import op
import sqlalchemy as sa

revision = "u7scenarios"
down_revision = "u5premiumscreens"
branch_labels = None
depends_on = None

# Frozen copy of services/games/scenarios.py SEEDED: (title, steps, enabled).
SCENARIOS = (
    ("Сценарий А", '["try1", "try3", "empty", "empty", "video"]', True),
    ("Сценарий Б", '["try3", "empty", "empty", "video"]', True),
    ("Сценарий В", '["try1", "try1", "video"]', False),
)
TRY_GAMES = ("wheel", "mines")
TRIES = (1, 3)


def upgrade() -> None:
    op.create_table(
        "newbie_scenarios",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(64), nullable=False),
        sa.Column("steps", sa.JSON(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "newbie_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.BigInteger(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "scenario_id",
            sa.Integer(),
            sa.ForeignKey("newbie_scenarios.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("step", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("last_play_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.Column(
            "video_link_id",
            sa.Integer(),
            sa.ForeignKey("video_links.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.create_index("ix_newbie_runs_scenario_id", "newbie_runs", ["scenario_id"])
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(
            sa.Column(
                "scenario_run_id",
                sa.Integer(),
                sa.ForeignKey(
                    "newbie_runs.id", name="fk_game_plays_scenario_run", ondelete="SET NULL"
                ),
                nullable=True,
            )
        )
    with op.batch_alter_table("video_starter_slots") as batch:
        batch.add_column(sa.Column("gift", sa.Boolean(), nullable=False, server_default="0"))
    _seed()


def _seed() -> None:
    bind = op.get_bind()
    for title, steps, enabled in SCENARIOS:
        bind.execute(
            sa.text("INSERT INTO newbie_scenarios (title, steps, enabled) VALUES (:t, :s, :e)"),
            {"t": title, "s": steps, "e": enabled},
        )
    for kind in TRY_GAMES:
        tier = bind.execute(
            sa.text(
                "SELECT game_tiers.id FROM game_tiers JOIN games ON games.id = game_tiers.game_id "
                "WHERE games.kind = :k ORDER BY game_tiers.level, game_tiers.id LIMIT 1"
            ),
            {"k": kind},
        ).scalar()
        if tier is None:
            continue
        for tries in TRIES:
            has = bind.execute(
                sa.text(
                    "SELECT 1 FROM game_prizes WHERE tier_id = :t AND videos_count = 0 "
                    "AND tries_count = :n"
                ),
                {"t": tier, "n": tries},
            ).scalar()
            if has is None:
                bind.execute(
                    sa.text(
                        "INSERT INTO game_prizes (tier_id, videos_count, tries_count, weight, "
                        "paid_weight, titles) VALUES (:t, 0, :n, 1, 1, '{}')"
                    ),
                    {"t": tier, "n": tries},
                )


def downgrade() -> None:
    with op.batch_alter_table("video_starter_slots") as batch:
        batch.drop_column("gift")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_constraint("fk_game_plays_scenario_run", type_="foreignkey")
        batch.drop_column("scenario_run_id")
    op.drop_index("ix_newbie_runs_scenario_id", "newbie_runs")
    op.drop_table("newbie_runs")
    op.drop_table("newbie_scenarios")
