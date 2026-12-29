"""The prizes «Барабаны» start with (rebalanced economy, the biggest prize 1 000 stars; the owner
edits them in the bot). For a new database; the migration zv1reelsrebalance updates databases that
still hold the ze1reels defaults.

Each row: kind, amount, symbol, length, rows, weight (the day's free try and won ones), paid_weight
(bought ones). Each weight adds up to 100 000; the limits and the fund (limits.py, fund.py) only
lower the average return."""

from shop_bot.db.models.reels import ReelPrize

PRIZES: tuple[tuple[str, int, str | None, int, int, int, int], ...] = (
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
FIELDS = ("kind", "amount", "symbol", "length", "rows", "weight", "paid_weight")


def prizes() -> list[ReelPrize]:
    return [ReelPrize(**dict(zip(FIELDS, row, strict=True))) for row in PRIZES]
