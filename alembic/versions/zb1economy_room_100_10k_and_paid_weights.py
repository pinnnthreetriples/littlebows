"""Rebalances the secret room wheel (100..10 000 stars, no empty), paid wheel weights, and raises
`withdraw_min` to 500 stars.

REWRITES DATA: replaces `room_sectors` with the 8-sector 100..10 000 star wheel (average 129.60
stars/key), adjusts `game_prizes.paid_weight` on the main pool tier so paid RTP at 25 stars/spin
stays around 45.7% (safely under MAX_RTP = 85%), and sets `settings.withdraw_min` to 500.
Historical `room_spins` and `game_plays` are untouched. Downgrade restores the previous 8-sector
room wheel, `withdraw_min = 100`, and `paid_weight = weight`.
"""

import sqlalchemy as sa
from alembic import op

revision = "zb1economy"
down_revision = "zadiscorddrop"
branch_labels = None
depends_on = None

NEW_ROOM: tuple[tuple[int, int, int], ...] = (
    (1, 10000, 2),
    (2, 100, 6800),
    (3, 200, 450),
    (4, 125, 1600),
    (5, 750, 60),
    (6, 150, 900),
    (7, 2500, 28),
    (8, 350, 160),
)
OLD_ROOM: tuple[tuple[int, int, int], ...] = (
    (1, 100, 1),
    (2, 0, 30),
    (3, 5, 25),
    (4, 20, 10),
    (5, 2, 30),
    (6, 30, 6),
    (7, 10, 15),
    (8, 50, 3),
)
PAID_BY_VIDEOS: dict[int, tuple[int, ...]] = {0: (100,), 1: (5, 2), 2: (1, 0)}
PAID_BY_TRIES: dict[int, int] = {1: 12, 3: 3}


def _replace_room(bind, rows: tuple[tuple[int, int, int], ...]) -> None:
    bind.execute(sa.text("DELETE FROM room_sectors"))
    for sector_id, stars, weight in rows:
        bind.execute(
            sa.text("INSERT INTO room_sectors (id, stars, weight) VALUES (:id, :stars, :weight)"),
            {"id": sector_id, "stars": stars, "weight": weight},
        )


def _set_setting(bind, key: str, value: str) -> None:
    bind.execute(
        sa.text(
            "INSERT INTO settings (key, value) VALUES (:k, :v) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ),
        {"k": key, "v": value},
    )


def _rebalance_paid_weights(bind) -> None:
    tier_id = bind.execute(
        sa.text(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        )
    ).scalar()
    if tier_id is None:
        return
    prizes = bind.execute(
        sa.text(
            "SELECT id, videos_count, tries_count, discount_pct, weight "
            "FROM game_prizes WHERE tier_id = :t ORDER BY id"
        ),
        {"t": tier_id},
    ).all()
    seen: dict[int, int] = {}
    for prize_id, videos, tries, discount, weight in prizes:
        if weight <= 0:
            new_pw = 0
        elif discount > 0:
            continue
        elif tries > 0:
            new_pw = PAID_BY_TRIES.get(tries, 0)
        else:
            seq = PAID_BY_VIDEOS.get(videos)
            idx = seen.get(videos, 0)
            seen[videos] = idx + 1
            new_pw = seq[idx] if seq and idx < len(seq) else 0
        bind.execute(
            sa.text("UPDATE game_prizes SET paid_weight = :pw WHERE id = :id"),
            {"pw": new_pw, "id": prize_id},
        )


def upgrade() -> None:
    bind = op.get_bind()
    _replace_room(bind, NEW_ROOM)
    _rebalance_paid_weights(bind)
    _set_setting(bind, "withdraw_min", "500")


def downgrade() -> None:
    bind = op.get_bind()
    _replace_room(bind, OLD_ROOM)
    bind.execute(sa.text("UPDATE game_prizes SET paid_weight = weight"))
    _set_setting(bind, "withdraw_min", "100")
