"""The gifts of the daily streak (services/games/streak.py): what a free play gave for days in a row.

ADDS `game_plays.streak_gift` («try», «key», «coupon», «stars»; empty: nothing), and
`streak_amount`. The streak's tries given so far are written
there too, from `streak_tries`, which stays as it is. Nothing is dropped.
"""

import sqlalchemy as sa
from alembic import op

revision = "ze1streakgifts"
down_revision = "zd1gifts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(
            sa.Column("streak_gift", sa.String(length=8), nullable=False, server_default="")
        )
        batch.add_column(
            sa.Column("streak_amount", sa.Integer(), nullable=False, server_default="0")
        )
    op.execute(
        "UPDATE game_plays SET streak_gift = 'try', streak_amount = streak_tries "
        "WHERE streak_tries > 0"
    )


def downgrade() -> None:
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("streak_amount")
        batch.drop_column("streak_gift")
