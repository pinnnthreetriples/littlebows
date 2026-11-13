"""Hidden limits of the free game: a weight for bought tries and the limits a play hit.

`game_prizes.paid_weight` draws a prize for a bought try; every prize keeps its chances, so it
starts as a copy of `weight`. `game_plays.capped` lists the hidden limits that took prizes out of
a play's draw (empty for the plays so far). The index on created_at serves "videos given this
week" over all the players."""

from alembic import op
import sqlalchemy as sa

revision = "t2shadowlimits"
down_revision = "t1triessource"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("game_prizes") as batch:
        batch.add_column(
            sa.Column("paid_weight", sa.Integer(), nullable=False, server_default="0")
        )
    op.execute(sa.text("UPDATE game_prizes SET paid_weight = weight"))
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(
            sa.Column("capped", sa.String(length=64), nullable=False, server_default="")
        )
    op.create_index("ix_game_plays_created", "game_plays", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_game_plays_created", table_name="game_plays")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("capped")
    with op.batch_alter_table("game_prizes") as batch:
        batch.drop_column("paid_weight")
