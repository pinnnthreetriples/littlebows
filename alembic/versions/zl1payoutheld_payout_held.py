"""When a refund of the player's payment stopped a withdrawal (services/stars_refund.py).

ADDS `payouts.held_at`, empty for the withdrawals made before it. Nothing else is touched; the table
is not rebuilt, so it keeps its trigger (db/guards.py).
"""

import sqlalchemy as sa
from alembic import op

revision = "zl1payoutheld"
down_revision = "zk1nosupport"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("payouts", sa.Column("held_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("payouts", "held_at")
