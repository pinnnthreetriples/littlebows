"""Where an invoice was asked for, and when a player was reminded, blocked the bot or came back
(services/games/asked_report.py).

ADDS ONLY: the column `place` of `invoices` with an index by date, and the table `contact_moves`.
No row that exists is changed: the older invoices have no place. The downgrade drops what this added.
"""

import sqlalchemy as sa
from alembic import op

revision = "zt1contacts"
down_revision = "zs1playdraws"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("invoices", sa.Column("place", sa.String(length=16), nullable=True))
    op.create_index("ix_invoices_created", "invoices", ["created_at"])
    op.create_table(
        "contact_moves",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column(
            "at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_contact_moves_kind_at", "contact_moves", ["kind", "at"])
    op.create_index("ix_contact_moves_user_id", "contact_moves", ["user_id"])


def downgrade() -> None:
    op.drop_table("contact_moves")
    op.drop_index("ix_invoices_created", table_name="invoices")
    op.drop_column("invoices", "place")
