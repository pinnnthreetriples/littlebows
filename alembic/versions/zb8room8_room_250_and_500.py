"""The secret room's wheel gets two sectors, 250 and 500 stars: 8 sectors, the average key still
120.9 stars (the 125-star sector gives weight to the 100-star one).

THIS MIGRATION REWRITES DATA: `room_sectors` is replaced, but only when it is exactly the wheel
zb7roomtop left; a wheel the owner changed since stays as it is. Spins already made keep their
stars. The downgrade restores nothing."""

import sqlalchemy as sa
from alembic import op

revision = "zb8room8"
down_revision = "zb7roomtop"
branch_labels = None
depends_on = None

BEFORE = [(100, 6830), (200, 450), (125, 1600), (750, 60), (150, 900), (350, 160)]
AFTER = [
    (100, 7630),
    (500, 40),
    (125, 760),
    (250, 100),
    (750, 60),
    (150, 900),
    (350, 160),
    (200, 350),
]


def upgrade() -> None:
    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT stars, weight FROM room_sectors ORDER BY id")).all()
    if [tuple(row) for row in rows] != BEFORE:
        return
    conn.execute(sa.text("DELETE FROM room_sectors"))
    for place, (stars, weight) in enumerate(AFTER, start=1):
        conn.execute(
            sa.text("INSERT INTO room_sectors (id, stars, weight) VALUES (:id, :stars, :weight)"),
            {"id": place, "stars": stars, "weight": weight},
        )


def downgrade() -> None:
    """The old wheel is not restored."""
