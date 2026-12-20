"""Rebalances the secret room wheel (100..10 000 stars, no empty), computes paid wheel weights
against the live database's prize pool and spin price (targeting ~47% RTP), and raises
`withdraw_min` to 500 stars.

REWRITES DATA: replaces `room_sectors` with the 8-sector 100..10 000 star wheel (average 129.60
stars/key), fits `game_prizes.paid_weight` on the main wheel tier to target ~47% paid RTP (using
the database's actual `game_try_price_stars` and prize pool, keeping high-video sectors like
«5 видео» winnable whenever they fit the budget), and sets `settings.withdraw_min` to 500.
Historical `room_spins`, `game_plays` and non-wheel tiers are untouched. Downgrade restores the
previous 8-sector room wheel, `withdraw_min = 100`, and `paid_weight = weight` on the wheel tier.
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
ROOM_AVG = sum(s * w for _, s, w in NEW_ROOM) / sum(w for _, _, w in NEW_ROOM)
TARGET_RTP = 0.47
MAX_FIT_RTP = 0.55
PAID_BY_TRIES: dict[int, int] = {1: 14, 3: 3}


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


def _wheel_tier_id(bind) -> int | None:
    return bind.execute(
        sa.text(
            "SELECT t.id FROM game_tiers t JOIN games g ON g.id = t.game_id "
            "WHERE g.kind = 'wheel' ORDER BY t.level, t.id LIMIT 1"
        )
    ).scalar()


def _spin_price(bind) -> int:
    raw = bind.execute(
        sa.text("SELECT value FROM settings WHERE key = 'game_try_price_stars'")
    ).scalar()
    if isinstance(raw, str) and raw.isdigit() and int(raw) > 0:
        return int(raw)
    return 25


def _rtp(rows: list[tuple[int, int, int, int, int, int]], pws: list[int], price: int) -> float:
    total = sum(pws)
    if total <= 0 or price <= 0:
        return 0.0
    q = sum(r[1] * pw for r, pw in zip(rows, pws, strict=True)) / total
    m = sum(r[2] * pw for r, pw in zip(rows, pws, strict=True)) / total
    return (q / (1 - m)) * ROOM_AVG / price if m < 1 else 999.0


def _fit_paid_weights(rows: list[tuple[int, int, int, int, int, int]], price: int) -> list[int]:
    pws = [
        0
        if w <= 0
        else min(max(cur_pw if cur_pw > 0 else w, 1), 100)
        if discount > 0
        else PAID_BY_TRIES.get(tries, 1)
        if tries > 0
        else 100
        if videos == 0
        else 0
        for _, videos, tries, discount, w, cur_pw in rows
    ]
    seen_big: set[int] = set()
    for idx in sorted(
        (i for i, r in enumerate(rows) if r[1] > 1 and r[4] > 0), key=lambda i: rows[i][1]
    ):
        if rows[idx][1] in seen_big:
            continue
        pws[idx] = 1
        if _rtp(rows, pws, price) <= TARGET_RTP - 0.05:
            seen_big.add(rows[idx][1])
        else:
            pws[idx] = 0
    ones = [i for i, r in enumerate(rows) if r[1] == 1 and r[4] > 0]
    if not ones:
        return pws
    best, best_diff = list(pws), abs(_rtp(rows, pws, price) - TARGET_RTP)
    for step in range(1, 30):
        cand = list(pws)
        for k, idx in enumerate(ones):
            cand[idx] = min(100, step if k == 0 else max(0, step // 2))
        val = _rtp(rows, cand, price)
        if val <= MAX_FIT_RTP and abs(val - TARGET_RTP) < best_diff:
            best, best_diff = cand, abs(val - TARGET_RTP)
    return best


def _rebalance_paid_weights(bind) -> None:
    tier_id = _wheel_tier_id(bind)
    if tier_id is None:
        return
    rows = [
        tuple(r)
        for r in bind.execute(
            sa.text(
                "SELECT id, videos_count, tries_count, discount_pct, weight, paid_weight "
                "FROM game_prizes WHERE tier_id = :t ORDER BY id"
            ),
            {"t": tier_id},
        ).all()
    ]
    for (prize_id, *_), new_pw in zip(
        rows, _fit_paid_weights(rows, _spin_price(bind)), strict=True
    ):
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
    tier_id = _wheel_tier_id(bind)
    if tier_id is not None:
        bind.execute(
            sa.text("UPDATE game_prizes SET paid_weight = weight WHERE tier_id = :t"),
            {"t": tier_id},
        )
    _set_setting(bind, "withdraw_min", "100")
