"""The game wallet has two accounts (the owner, 2026-12-19: «то, что пополнил человек, нельзя
вывести, можно только то, что выиграл»): stars to play with and stars that can be taken out.

ADDS ONLY: the column `users.game_stars_out`, how many of the player's `game_stars` can be taken
out. It starts as the whole balance the player has at this moment: until now every star could be
taken out, and nobody loses that. From here on a top-up adds stars to play with, a win adds stars
to take out, a spend takes the ones to play with first (repos/wallet.py). Nothing that exists is
changed. The downgrade drops the column.
"""

from alembic import op
import sqlalchemy as sa

revision = "z9starsout"
down_revision = "z8peekrecut"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(
            sa.Column("game_stars_out", sa.Integer(), server_default="0", nullable=False)
        )
    op.get_bind().execute(sa.text("UPDATE users SET game_stars_out = game_stars"))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.drop_column("game_stars_out")
