"""The secret room's wheel loses its two huge sectors, 2500 and 10 000 stars: their weight goes to
the 100-star sector and the places are renumbered 1..N.

THIS MIGRATION REWRITES DATA: rows of `room_sectors` are deleted and the rest renumbered. A wheel
without a 100-star sector, without either huge sector, or one that would be left with fewer than
4 sectors is the owner's own and stays as it is. Spins already made keep their stars
(`room_spins.stars`); their `prize_id` is the place the sector had then. The downgrade restores
nothing."""

import sqlalchemy as sa
from alembic import op

revision = "zb7roomtop"
down_revision = "zb6stoploss"
branch_labels = None
depends_on = None

HUGE = (2500, 10_000)
TO = 100  # the sector that takes their weight
LEAST = 4  # a wheel has 4 to 12 sectors


def upgrade() -> None:
    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT id, stars, weight FROM room_sectors ORDER BY id")).all()
    gone = [row for row in rows if row.stars in HUGE]
    kept = [[row.stars, row.weight] for row in rows if row.stars not in HUGE]
    takes = next((sector for sector in kept if sector[0] == TO), None)
    if not gone or takes is None or len(kept) < LEAST:
        return
    takes[1] += sum(row.weight for row in gone)
    conn.execute(sa.text("DELETE FROM room_sectors"))
    for place, (stars, weight) in enumerate(kept, start=1):
        conn.execute(
            sa.text("INSERT INTO room_sectors (id, stars, weight) VALUES (:id, :stars, :weight)"),
            {"id": place, "stars": stars, "weight": weight},
        )


def downgrade() -> None:
    """The removed sectors are not restored."""
