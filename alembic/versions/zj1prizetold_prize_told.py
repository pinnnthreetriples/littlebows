"""When the player was told of the videos of an order (services/games/deliver.py).

ADDS `orders.notified_at`. The orders made before it count as told: nobody gets an old prize again. A
game's order not given yet (a deck still held for the player's choice, or one in the queue) does not:
its message goes when it is given. Nothing else is touched; the table is not rebuilt, so it keeps its
trigger (db/guards.py).
"""

import sqlalchemy as sa
from alembic import op

revision = "zj1prizetold"
down_revision = "zi1refundtold"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("notified_at", sa.DateTime(), nullable=True))
    op.execute(
        "UPDATE orders SET notified_at = created_at"
        " WHERE NOT (source = 'game' AND status IN ('pending', 'delivering'))"
    )


def downgrade() -> None:
    op.drop_column("orders", "notified_at")
