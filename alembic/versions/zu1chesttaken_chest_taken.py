"""The chests of a won video are taken one by one, as those of a discount are
(services/games/chest_rest.py): `newbie_chests.taken` keeps which (bit n: chest n).

ADDS the column `taken` (0) to `newbie_chests` and fills it for the chests already there from what
they hold: all three when they were taken at once or the others were bought later, the one opened
for free, the first when time ran out. No other data is changed or dropped. The downgrade drops the
column.
"""

import sqlalchemy as sa
from alembic import op

revision = "zu1chesttaken"
down_revision = "zt1contacts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("newbie_chests") as batch:
        batch.add_column(sa.Column("taken", sa.Integer(), server_default="0", nullable=False))
    op.execute(
        "UPDATE newbie_chests SET taken = CASE WHEN outcome = 'all' OR rest = 'taken' THEN 7 "
        "WHEN outcome = 'late' THEN 1 "
        "WHEN outcome = 'one' AND chest IS NOT NULL THEN 1 << chest ELSE 0 END"
    )


def downgrade() -> None:
    with op.batch_alter_table("newbie_chests") as batch:
        batch.drop_column("taken")
