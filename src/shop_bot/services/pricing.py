import math
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from fractions import Fraction

# Money is stored in US cents; fixed promo codes are set in whole dollars.
CENTS = 100


@dataclass(frozen=True)
class Promo:
    code: str
    kind: str
    value: int


@dataclass(frozen=True)
class Quote:
    price: int
    discount: int
    total: int


def discount_for(price: int, promo: Promo | None) -> int:
    if promo is None:
        return 0
    if promo.kind == "percent":
        return max(0, min(price, price * promo.value // 100))
    return max(0, min(price, promo.value * CENTS))


def make_quote(price: int, promo: Promo | None) -> Quote:
    discount = discount_for(price, promo)
    return Quote(price, discount, price - discount)


def percent_of(amount: int, percent: int) -> int:
    return max(0, amount * percent // 100)


def parse_money(raw: str) -> int:
    """Dollars typed by an admin («12», «12.5», «$12,50») to cents."""
    text = raw.replace(" ", "").replace("$", "")
    if re.search(r",\d{3}(?!\d)", text):
        raise ValueError(raw)  # «1,000» may mean a thousand, not one dollar
    text = text.replace(",", ".")
    try:
        value = Decimal(text)
        exact = value.is_finite() and value == value.quantize(Decimal("0.01"))
    except InvalidOperation as error:
        raise ValueError(raw) from error
    if not exact or value < 0:
        raise ValueError(raw)
    return int(value * CENTS)


def parse_amounts(raw: str) -> tuple[int, ...]:
    values = tuple(int(part) for part in raw.replace(" ", "").split(",") if part)
    if not values or any(v <= 0 for v in values):
        raise ValueError("Суммы должны быть положительными числами через запятую.")
    return values


def stars_for(cents: int, star_price_usd: str) -> int:
    """Whole stars covering the sum, rounded up; exact fractions, so 0.013 never drifts."""
    return max(1, math.ceil(Fraction(cents, CENTS) / Fraction(star_price_usd)))


def stars_value(stars: int, star_price_usd: str) -> int:
    """Cents the stars are worth, rounded down: a payment never credits more than it brought."""
    return max(0, math.floor(Fraction(stars) * Fraction(star_price_usd) * CENTS))


def usd(cents: int) -> str:
    dollars, rest = divmod(abs(cents), CENTS)
    text = "$" + f"{dollars:,}".replace(",", " ") + (f".{rest:02d}" if rest else "")
    return f"−{text}" if cents < 0 else text


def rub(amount: float) -> str:
    return f"{round(amount):,}".replace(",", " ") + " ₽"
