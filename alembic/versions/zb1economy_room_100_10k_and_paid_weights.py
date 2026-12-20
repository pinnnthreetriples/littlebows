"""Rebalances the secret room wheel (100..10 000 stars, no empty), ensures the 10-video jackpot
sector is present on the main wheel (when missing and under 12 distinct sectors), computes
scale-500 paid wheel weights against the live database's prize pool and spin price (targeting ~47%
RTP with every visible video prize >= 1), and raises `withdraw_min` to 500 stars.

REWRITES DATA: replaces `room_sectors` with the 8-sector 100..10 000 star wheel (average 129.60
stars/key), optionally inserts the 10-video prize (`weight=1`, `title=NULL`) into the main wheel
tier when no 10-video prize exists and distinct sectors < 12, fits `game_prizes.paid_weight` on
the main wheel tier in scale 500 (empty=500, tries/discounts x5, every visible video prize >= 1,
monotone `pw(10) <= pw(5) <= pw(1)`, target ~47% paid RTP, cap 55%), and sets
`settings.withdraw_min` to 500. Historical `room_spins`, `game_plays` and non-wheel tiers are
untouched. Downgrade restores the previous 8-sector room wheel, removes the added 10-video prize
(if inserted by this migration), resets `paid_weight = weight` on the wheel tier, and restores
`withdraw_min = 100`.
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
PAID_WEIGHT_MAX = 1000
WHEEL_SECTORS = 12
EMPTY_PAID_WEIGHT = 500
PAID_BY_TRIES: dict[int, int] = {1: 70, 3: 15}
ADDED_TEN_KEY = "_zb1_added_ten_id"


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


def _ensure_ten_videos(bind, tier_id: int) -> None:
    rows = bind.execute(
        sa.text(
            "SELECT videos_count, tries_count, discount_pct FROM game_prizes WHERE tier_id = :t"
        ),
        {"t": tier_id},
    ).all()
    if any(v == 10 and tr == 0 and (d or 0) == 0 for v, tr, d in rows):
        return
    if len({(v, tr, d or 0) for v, tr, d in rows}) >= WHEEL_SECTORS:
        return
    res = bind.execute(
        sa.text(
            "INSERT INTO game_prizes (tier_id, videos_count, tries_count, discount_pct, "
            "weight, paid_weight, title, titles) VALUES (:t, 10, 0, 0, 1, 1, NULL, '{}')"
        ),
        {"t": tier_id},
    )
    if res.lastrowid is not None:
        _set_setting(bind, ADDED_TEN_KEY, str(res.lastrowid))


def _remove_added_ten(bind) -> None:
    raw = bind.execute(
        sa.text("SELECT value FROM settings WHERE key = :k"), {"k": ADDED_TEN_KEY}
    ).scalar()
    if isinstance(raw, str) and raw.isdigit():
        bind.execute(sa.text("DELETE FROM game_prizes WHERE id = :id"), {"id": int(raw)})
    bind.execute(sa.text("DELETE FROM settings WHERE key = :k"), {"k": ADDED_TEN_KEY})


def _rtp(rows: list[tuple[int, int, int, int, int, int]], pws: list[int], price: int) -> float:
    total = sum(pws)
    if total <= 0 or price <= 0:
        return 0.0
    q = sum(r[1] * pw for r, pw in zip(rows, pws, strict=True)) / total
    m = sum(r[2] * pw for r, pw in zip(rows, pws, strict=True)) / total
    return (q / (1 - m)) * ROOM_AVG / price if m < 1 else 999.0


def _base_paid_weights(rows: list[tuple[int, int, int, int, int, int]]) -> list[int]:
    return [
        0
        if w <= 0
        else min(PAID_WEIGHT_MAX, max(1, (cur_pw if cur_pw > 0 else w) * 5))
        if discount > 0
        else PAID_BY_TRIES.get(tries, 5)
        if tries > 0
        else EMPTY_PAID_WEIGHT
        if videos == 0
        else 1
        for _, videos, tries, discount, w, cur_pw in rows
    ]


def _fit_paid_weights(rows: list[tuple[int, int, int, int, int, int]], price: int) -> list[int]:
    pws = _base_paid_weights(rows)
    vids = sorted(
        (i for i, r in enumerate(rows) if r[1] > 0 and r[4] > 0),
        key=lambda i: (rows[i][1], -rows[i][4], i),
    )
    if not vids:
        return pws
    max_v = rows[vids[-1]][1]
    scores = [rows[i][4] / (rows[i][1] ** 0.5) for i in vids]
    best, best_diff = list(pws), abs(_rtp(rows, pws, price) - TARGET_RTP)
    for step in range(1, 200):
        scale = step * 0.1
        cand, prev = list(pws), PAID_WEIGHT_MAX
        for idx, sc in zip(vids, scores, strict=True):
            val = (
                1
                if rows[idx][1] == max_v and len(vids) > 1
                else max(1, min(prev, round(sc * scale)))
            )
            cand[idx] = prev = val
        val_rtp = _rtp(rows, cand, price)
        if val_rtp <= MAX_FIT_RTP and abs(val_rtp - TARGET_RTP) < best_diff:
            best, best_diff = cand, abs(val_rtp - TARGET_RTP)
    floor_first = best[vids[1]] if len(vids) > 1 else 1
    for w0 in range(floor_first, PAID_WEIGHT_MAX + 1):
        cand = list(best)
        cand[vids[0]] = w0
        val_rtp = _rtp(rows, cand, price)
        if val_rtp <= MAX_FIT_RTP and abs(val_rtp - TARGET_RTP) < best_diff:
            best, best_diff = cand, abs(val_rtp - TARGET_RTP)
        if val_rtp > MAX_FIT_RTP:
            break
    return best


def _rebalance_paid_weights(bind) -> None:
    tier_id = _wheel_tier_id(bind)
    if tier_id is None:
        return
    _ensure_ten_videos(bind, tier_id)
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
    _remove_added_ten(bind)
    tier_id = _wheel_tier_id(bind)
    if tier_id is not None:
        bind.execute(
            sa.text("UPDATE game_prizes SET paid_weight = weight WHERE tier_id = :t"),
            {"t": tier_id},
        )
    _set_setting(bind, "withdraw_min", "100")
