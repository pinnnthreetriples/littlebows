"""An index for the feed of the latest wins: `room_spins` by `created_at`.

ADDS the index `ix_room_spins_created` so the feed of the latest wins (services/games/wins_feed.py)
reads the spins of the last days without reading every spin. No data is changed or dropped.

The downgrade drops the index.
"""

from alembic import op

revision = "y3spinsindex"
down_revision = "y2wording"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_room_spins_created", "room_spins", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_room_spins_created", table_name="room_spins")
