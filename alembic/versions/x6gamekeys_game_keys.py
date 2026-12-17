"""The secret room: keys, a star wallet and its ledger.

ADDS the columns `users.game_keys` and `users.game_stars` (0 for every user), the nullable
columns `game_plays.held_at`, `game_plays.deck_sold` and `game_plays.deck_kept` (a won deck of
videos waiting for the player's choice), and the tables `room_spins` and `star_moves`. No data is
changed or dropped.

The downgrade drops the tables and the columns.
"""

from alembic import op
import sqlalchemy as sa

revision = "x6gamekeys"
down_revision = "x5menulabels"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("game_keys", sa.Integer(), server_default="0", nullable=False))
        batch.add_column(sa.Column("game_stars", sa.Integer(), server_default="0", nullable=False))
    with op.batch_alter_table("game_plays") as batch:
        batch.add_column(sa.Column("held_at", sa.DateTime(), nullable=True))
        batch.add_column(sa.Column("deck_sold", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("deck_kept", sa.Integer(), nullable=True))
    op.create_table(
        "room_spins",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("prize_id", sa.Integer(), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_id"),
    )
    op.create_table(
        "star_moves",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("ref", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_star_moves_user_id_id", "star_moves", ["user_id", "id"])


def downgrade() -> None:
    op.drop_index("ix_star_moves_user_id_id", table_name="star_moves")
    op.drop_table("star_moves")
    op.drop_table("room_spins")
    with op.batch_alter_table("game_plays") as batch:
        batch.drop_column("deck_kept")
        batch.drop_column("deck_sold")
        batch.drop_column("held_at")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("game_stars")
        batch.drop_column("game_keys")
