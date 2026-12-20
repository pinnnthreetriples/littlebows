import re
from decimal import Decimal, InvalidOperation

# Money is stored in US cents.
CENTS = 100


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
    parts = [part for part in raw.replace(" ", "").split(",") if part]
    if not parts or not all(part.isdecimal() and int(part) > 0 for part in parts):
        raise ValueError("Суммы должны быть положительными числами через запятую.")
    return tuple(int(part) for part in parts)


def usd(cents: int) -> str:
    dollars, rest = divmod(abs(cents), CENTS)
    text = "$" + f"{dollars:,}".replace(",", " ") + (f".{rest:02d}" if rest else "")
    return f"−{text}" if cents < 0 else text
