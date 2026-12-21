"""The chests of a «Скидка» sector are bought one by one in any order (services/games/sale.py):
`sale_chests.taken` keeps which (bit n: chest n).

ADDS the column `taken` (0) to `sale_chests` and fills it for the offers already there from what
they hold: all three when the offer sold three, else the one chest bought alone (`chest`). No other
data is changed or dropped. The downgrade drops the column.
"""

import sqlalchemy as sa
from alembic import op

revision = "zc1saletaken"
down_revision = "zc0ownerfinal"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("sale_chests") as batch:
        batch.add_column(sa.Column("taken", sa.Integer(), server_default="0", nullable=False))
    op.execute(
        "UPDATE sale_chests SET taken = CASE WHEN bought >= 3 THEN 7 "
        "WHEN chest IS NOT NULL AND bought > 0 THEN 1 << chest ELSE 0 END"
    )


def downgrade() -> None:
    with op.batch_alter_table("sale_chests") as batch:
        batch.drop_column("taken")
