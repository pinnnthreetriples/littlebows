"""The daily streak of the free game: the bonus tries a free play gave for the streak.

`game_plays.streak_tries` is 0 for the plays so far. It stays apart from `tries_count` (the tries
won as a prize), so the hidden daily cap of won tries does not count the streak's."""

from alembic import op
import sqlalchemy as sa

revision = "t3retention"
down_revision = "t2shadowlimits"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(
            sa.Column("streak_tries", sa.Integer(), nullable=False, server_default="0")
        )


def downgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("streak_tries")
