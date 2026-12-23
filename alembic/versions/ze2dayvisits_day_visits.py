"""Who was active on which shop day, and where: the bot, the game, the site («👣 Заходили»).

ADDS the table `day_visits`, empty: the days before this release are not known. No data is changed
or dropped. The downgrade drops the table.
"""

import sqlalchemy as sa
from alembic import op

revision = "ze2dayvisits"
down_revision = "ze1streakgifts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "day_visits",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("day", sa.String(length=10), nullable=False),
        sa.Column("place", sa.String(length=4), nullable=False),
        sa.Column("first_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "day", "place"),
    )
    op.create_index("ix_day_visits_first_at", "day_visits", ["first_at"])


def downgrade() -> None:
    op.drop_index("ix_day_visits_first_at", table_name="day_visits")
    op.drop_table("day_visits")
