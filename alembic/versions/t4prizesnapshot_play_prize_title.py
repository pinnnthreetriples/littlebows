"""A play keeps the name of the prize it won: `game_plays.prize_title` and `prize_titles`.

Before, a play's result and history took the name from the prize as it is now, so after the owner
edited a prize old wins were renamed. The plays so far get the prize's current name only where the
prize still gives what the play won (same videos and tries); otherwise the name stays empty and the
play is called by what it gave («N видео», «🎟 Попытка», «Пусто»)."""

from alembic import op
import sqlalchemy as sa

revision = "t4prizesnapshot"
down_revision = "t4supportsimple"
branch_labels = None
depends_on = None

SAME_PRIZE = (
    "FROM game_prizes p WHERE p.id = game_plays.prize_id "
    "AND p.videos_count = game_plays.videos_count AND p.tries_count = game_plays.tries_count"
)


def upgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(sa.Column("prize_title", sa.String(length=64), nullable=True))
        batch.add_column(
            sa.Column("prize_titles", sa.JSON(), nullable=False, server_default="{}")
        )
    op.execute(
        sa.text(
            f"UPDATE game_plays SET prize_title = (SELECT p.title {SAME_PRIZE}), "
            f"prize_titles = COALESCE((SELECT p.titles {SAME_PRIZE}), '{{}}') "
            f"WHERE EXISTS (SELECT 1 {SAME_PRIZE})"
        )
    )


def downgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("prize_titles")
        batch.drop_column("prize_title")
