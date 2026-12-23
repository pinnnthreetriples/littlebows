"""The messages to the admins that nobody has yet (services/admin_alerts.py).

ADDS the table `admin_alerts`. Nothing else is touched.
"""

import sqlalchemy as sa
from alembic import op

revision = "zg1adminalerts"
down_revision = "zf1adminjournal"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "admin_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("next_at", sa.DateTime(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("buttons", sa.JSON(), nullable=False),
        sa.Column("others", sa.String(length=200), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("admin_alerts")
