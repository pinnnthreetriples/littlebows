"""The secret room's star wheel in the database, so the owner can edit it.

ADDS the table `room_sectors` with the 8 sectors the code had until now (sector 1..8: stars and
weight), so the wheel is the same after the upgrade. The spins already made keep their rows:
`room_spins.prize_id` is the sector's place 1..8, as before. No data is changed or dropped.

The downgrade drops the table (the code before it had the same wheel built in).
"""

from alembic import op
import sqlalchemy as sa

revision = "x7roomwheel"
down_revision = "x6gamekeys"
branch_labels = None
depends_on = None

# As shipped (services/seed_wallet.py ROOM_SECTORS): (stars, weight) of the sectors 1..8.
SECTORS = ((100, 1), (0, 30), (5, 25), (20, 10), (2, 30), (30, 6), (10, 15), (50, 3))


def upgrade() -> None:
    table = op.create_table(
        "room_sectors",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column("weight", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.bulk_insert(
        table,
        [
            {"id": n, "stars": stars, "weight": weight}
            for n, (stars, weight) in enumerate(SECTORS, start=1)
        ],
    )


def downgrade() -> None:
    op.drop_table("room_sectors")
