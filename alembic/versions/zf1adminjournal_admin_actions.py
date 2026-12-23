"""The journal of the admins' actions (services/admin_journal.py).

ADDS the table `admin_actions`. Nothing else is touched.
"""

import sqlalchemy as sa
from alembic import op

revision = "zf1adminjournal"
down_revision = "ze1streakgifts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "admin_actions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("admin_id", sa.BigInteger(), nullable=False),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("target", sa.String(length=200), nullable=False),
        sa.Column("before", sa.String(length=160), nullable=False),
        sa.Column("after", sa.String(length=160), nullable=False),
    )
    op.create_index("ix_admin_actions_at", "admin_actions", ["at"])


def downgrade() -> None:
    op.drop_index("ix_admin_actions_at", table_name="admin_actions")
    op.drop_table("admin_actions")
