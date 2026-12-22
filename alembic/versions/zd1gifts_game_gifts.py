"""The gifts for the stars spent in the games (services/games/gifts.py).

ADDS the table `game_gifts` (which gift a player took). No data is changed or dropped. The
downgrade drops the table.
"""

import sqlalchemy as sa
from alembic import op

revision = "zd1gifts"
down_revision = "zc1saletaken"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "game_gifts",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("spent", sa.Integer(), nullable=False),
        sa.Column("order_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "kind"),
    )


def downgrade() -> None:
    op.drop_table("game_gifts")
