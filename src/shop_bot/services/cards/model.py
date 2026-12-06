"""What a card shows, apart from how it is drawn (draw.py)."""

import hashlib
from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class Tile:
    """One number of the card: «Новые 46 ▲ 12%». `change` is the percent against the previous
    period of the same length; None when there is nothing to compare with."""

    label: str
    value: str
    change: float | None = None
    accent: bool = False


@dataclass(frozen=True)
class Series:
    """A number per day, drawn as bars: «Новые по дням»."""

    label: str
    days: tuple[date, ...]
    values: tuple[int, ...]
    total: str = ""
    color: str = "#3DDC97"


@dataclass(frozen=True)
class Card:
    title: str
    subtitle: str
    tiles: tuple[Tile, ...]
    charts: tuple[Series, ...] = field(default=())

    def key(self, prefix: str) -> str:
        """The name the drawn picture is kept under: the same numbers give the same key."""
        digest = hashlib.sha256(repr(self).encode()).hexdigest()[:24]
        return f"{prefix}:{digest}"


def change(now: int, before: int | None) -> float | None:
    """The percent `now` differs from `before`; None when `before` is unknown or zero."""
    if not before:
        return None
    return (now - before) * 100 / before
