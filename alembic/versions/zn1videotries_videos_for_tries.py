"""The videos of the chests are paid with tries (services/games/video_price.py).

ADDS ONLY. `newbie_chests` and `sale_chests` get `price_tries`, empty for the offers made before it (they
take today's price), `paid_tries` and, of them, `paid_bought`; `sale_chests` also gets `unit_tries`. The star
columns keep what was paid in stars. The setting of the old price in stars, `newbie_chests_price`, stays in the
table unread, so the code before this one still finds it after a rollback.
"""

import sqlalchemy as sa
from alembic import op

revision = "zn1videotries"
down_revision = "zm1peekeditor"
branch_labels = None
depends_on = None

TABLES = ("newbie_chests", "sale_chests")
PAID = ("paid_tries", "paid_bought")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("price_tries", sa.Integer(), nullable=True))
        for name in PAID:
            op.add_column(
                table, sa.Column(name, sa.Integer(), server_default="0", nullable=False)
            )
    op.add_column("sale_chests", sa.Column("unit_tries", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("sale_chests", "unit_tries")
    for table in TABLES:
        for name in (*PAID, "price_tries"):
            op.drop_column(table, name)
