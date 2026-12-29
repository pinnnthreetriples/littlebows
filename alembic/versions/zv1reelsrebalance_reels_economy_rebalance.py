"""Rebalance «Барабаны» economy: new default prize weights (10 stars replacing 15 stars) and
`reels_fund_pct` raised from 50% to 65%.

THIS MIGRATION REWRITES DATA, but only values still at their old defaults: a `reels_fund_pct` the
owner changed (or never stored: the new code default applies) and a `reel_prizes` table he edited
stay untouched. The downgrade puts the old values back where these ones still are."""

import sqlalchemy as sa
from alembic import op

revision = "zv1reelsrebalance"
down_revision = "zu1payaccount"
branch_labels = None
depends_on = None

PrizeRow = tuple[str, int, str | None, int, int, int, int]

OLD_PRIZES: tuple[PrizeRow, ...] = (
    ("empty", 0, None, 3, 1, 53_800, 40_900),
    ("stars", 5, "s1", 3, 1, 13_000, 13_000),
    ("stars", 25, "s1", 4, 1, 4_000, 4_000),
    ("stars", 15, "s2", 3, 1, 4_000, 8_000),
    ("stars", 50, "s2", 4, 1, 500, 2_000),
    ("stars", 30, "s3", 3, 1, 1_000, 4_500),
    ("stars", 100, "s3", 4, 1, 0, 1_200),
    ("stars", 250, "s4", 3, 1, 0, 500),
    ("stars", 1_000, "s4", 4, 1, 0, 50),
    ("tries", 1, "s5", 3, 1, 9_000, 9_000),
    ("tries", 3, "s5", 4, 1, 0, 1_000),
    ("discount", 25, "s6", 3, 1, 6_000, 6_000),
    ("discount", 50, "s6", 4, 1, 500, 1_000),
    ("coupon", 20, "s7", 3, 1, 8_000, 8_000),
    ("videos", 1, "s8", 3, 1, 200, 800),
    ("videos", 5, "s8", 4, 1, 0, 40),
    ("videos", 10, "s8", 4, 2, 0, 10),
)

NEW_PRIZES: tuple[PrizeRow, ...] = (
    ("empty", 0, None, 3, 1, 55_000, 39_500),
    ("stars", 5, "s1", 3, 1, 12_000, 12_000),
    ("stars", 25, "s1", 4, 1, 0, 7_500),
    ("stars", 10, "s2", 3, 1, 2_000, 11_500),
    ("stars", 50, "s2", 4, 1, 0, 2_500),
    ("stars", 30, "s3", 3, 1, 0, 5_000),
    ("stars", 100, "s3", 4, 1, 0, 1_200),
    ("stars", 250, "s4", 3, 1, 0, 450),
    ("stars", 1_000, "s4", 4, 1, 0, 50),
    ("tries", 1, "s5", 3, 1, 6_000, 6_000),
    ("tries", 3, "s5", 4, 1, 0, 800),
    ("discount", 25, "s6", 3, 1, 8_500, 5_000),
    ("discount", 50, "s6", 4, 1, 2_000, 1_000),
    ("coupon", 20, "s7", 3, 1, 10_000, 5_000),
    ("videos", 1, "s8", 3, 1, 4_500, 2_400),
    ("videos", 5, "s8", 4, 1, 0, 80),
    ("videos", 10, "s8", 4, 2, 0, 20),
)


def _move(back: bool) -> None:
    bind = op.get_bind()
    was_pct, now_pct = ("65", "50") if back else ("50", "65")
    bind.execute(
        sa.text("UPDATE settings SET value = :now WHERE key = 'reels_fund_pct' AND value = :was"),
        {"was": was_pct, "now": now_pct},
    )
    rows = bind.execute(
        sa.text(
            "SELECT id, kind, amount, symbol, length, rows, weight, paid_weight FROM reel_prizes"
        )
    ).fetchall()
    expected, target = (NEW_PRIZES, OLD_PRIZES) if back else (OLD_PRIZES, NEW_PRIZES)
    if len(rows) != len(expected) or {tuple(r[1:]) for r in rows} != set(expected):
        return
    by_line = {(r[0], r[2], r[3], r[4]): r for r in target}
    for row in rows:
        updated = by_line[(row[1], row[3], row[4], row[5])]
        bind.execute(
            sa.text(
                "UPDATE reel_prizes SET amount = :amount, weight = :weight, "
                "paid_weight = :paid_weight WHERE id = :id"
            ),
            {
                "id": row[0],
                "amount": updated[1],
                "weight": updated[5],
                "paid_weight": updated[6],
            },
        )


def upgrade() -> None:
    _move(back=False)


def downgrade() -> None:
    _move(back=True)
