"""An index for the decks still waiting for the player's choice.

ADDS the partial index `ix_game_plays_open_holds` on `game_plays.held_at` for the rows whose
`deck_sold` is NULL, so the background tick finds the expired holds without reading every play.
No data is changed or dropped.

The downgrade drops the index.
"""

from alembic import op
import sqlalchemy as sa

revision = "x8openholds"
down_revision = "x7roomwheel"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_game_plays_open_holds",
        "game_plays",
        ["held_at"],
        sqlite_where=sa.text("deck_sold IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_game_plays_open_holds", table_name="game_plays")
