"""When the player was told that a withdrawal is back on the balance (services/games/pay_out.py).

ADDS `payouts.notified_at`. The withdrawals rejected before it count as told: nobody gets a message
about an old one. Nothing else is touched; the table is not rebuilt, so it keeps its trigger
(db/guards.py).
"""

import sqlalchemy as sa
from alembic import op

revision = "zi1refundtold"
down_revision = "zh1moneyguards"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("payouts", sa.Column("notified_at", sa.DateTime(), nullable=True))
    op.execute(
        "UPDATE payouts SET notified_at = COALESCE(sent_at, created_at) WHERE status = 'rejected'"
    )


def downgrade() -> None:
    op.drop_column("payouts", "notified_at")
