# Money is stored in US cents.
CENTS = 100


def parse_amounts(raw: str) -> tuple[int, ...]:
    parts = [part for part in raw.replace(" ", "").split(",") if part]
    if not parts or not all(part.isdecimal() and int(part) > 0 for part in parts):
        raise ValueError("Суммы должны быть положительными числами через запятую.")
    return tuple(int(part) for part in parts)


def usd(cents: int) -> str:
    dollars, rest = divmod(abs(cents), CENTS)
    text = "$" + f"{dollars:,}".replace(",", " ") + (f".{rest:02d}" if rest else "")
    return f"−{text}" if cents < 0 else text
