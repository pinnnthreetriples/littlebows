"""Won and bought game tries apart, and the try every play spent.

`users.bonus_tries` holds the tries won as a prize or gifted by an admin; `users.game_tries` keeps
only bought ones. No try pack has ever been paid for, so every balance there now was won or
gifted: it moves to `bonus_tries`. `game_plays.source` is «free», «bonus» or «bought»; the plays
so far were free or spent a won try. The index on (user_id, created_at) serves "plays of a user
lately"."""

from alembic import op
import sqlalchemy as sa

revision = "t1triessource"
down_revision = "s4videosource"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("bonus_tries", sa.Integer(), nullable=False, server_default="0")
        )
    op.execute(sa.text("UPDATE users SET bonus_tries = game_tries, game_tries = 0"))
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(
            sa.Column("source", sa.String(length=8), nullable=False, server_default="bonus")
        )
    op.execute(sa.text("UPDATE game_plays SET source = CASE WHEN free THEN 'free' ELSE 'bonus' END"))
    op.create_index("ix_game_plays_user_created", "game_plays", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_game_plays_user_created", table_name="game_plays")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("source")
    op.execute(sa.text("UPDATE users SET game_tries = game_tries + bonus_tries"))
    with op.batch_alter_table("users") as batch:
        batch.drop_column("bonus_tries")
