"""What a card shows, apart from how it is drawn (draw.py): a head and blocks under it, top down.
A block is a lit number (`Hero`), a row of glass tiles (`Row`), bars by day (`Series`) or
horizontal bars of parts (`Rank`)."""

import hashlib
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

TONES = ("gold", "mint", "rose")


@dataclass(frozen=True)
class Tile:
    """One number of the card: «Новые 46 ▲ 12%». `change` is the percent against the previous
    period of the same length; None when there is nothing to compare with."""

    label: str
    value: str
    change: float | None = None


@dataclass(frozen=True)
class Hero:
    """The number of the card on a lit card, as the wheel's card in the lobby."""

    tile: Tile


@dataclass(frozen=True)
class Row:
    """Up to three numbers on glass tiles in one row."""

    tiles: tuple[Tile, ...]


@dataclass(frozen=True)
class Series:
    """A number per day, drawn as bars: «Новые по дням». `tone` is one of `TONES`."""

    label: str
    days: tuple[date, ...]
    values: tuple[int, ...]
    total: str = ""
    tone: str = "gold"


@dataclass(frozen=True)
class Line:
    """A line of a `Rank`: «Оплатили 5 · 11%» over a bar `share` of the width long (0..1), with
    its change in the rank's unit (None: nothing to compare with). `worse_up`: a rise is bad
    news («Никуда»), so its pill is red and a fall is mint."""

    label: str
    value: str
    share: float
    change: float | None = None
    tone: str = "gold"
    worse_up: bool = False


@dataclass(frozen=True)
class Rank:
    """Parts of a whole as horizontal bars: «По товарам», the steps of the funnel. On the title's
    right is either `note` (gold text) or `badge` (a pill, mint when `badge_on`); `unit` is
    what the changes of the lines are counted in: «%» or « п.п.»."""

    title: str
    lines: tuple[Line, ...]
    note: str = ""
    badge: str = ""
    badge_on: bool = True
    unit: str = "%"


Block = Hero | Row | Series | Rank


@dataclass(frozen=True)
class Card:
    """`badge` sits in the gold pill after «LittleBows», `heading` is the big title (the
    period), `subtitle` the line under it (its days)."""

    badge: str
    heading: str
    subtitle: str
    blocks: tuple[Block, ...] = ()

    @property
    def tiles(self) -> tuple[Tile, ...]:
        """Every number of the card, the lit one first."""
        found: list[Tile] = []
        for block in self.blocks:
            if isinstance(block, Hero):
                found.append(block.tile)
            elif isinstance(block, Row):
                found.extend(block.tiles)
        return tuple(found)

    @property
    def charts(self) -> tuple[Series, ...]:
        return tuple(block for block in self.blocks if isinstance(block, Series))

    @property
    def ranks(self) -> tuple[Rank, ...]:
        return tuple(block for block in self.blocks if isinstance(block, Rank))

    def key(self, prefix: str) -> str:
        """The name the drawn picture is kept under: the same numbers give the same key."""
        digest = hashlib.sha256(repr(self).encode()).hexdigest()[:24]
        return f"{prefix}:{digest}"


def stack(tiles: Iterable[Tile], *rest: Block) -> tuple[Block, ...]:
    """The first number lit, the next ones (at most three) in a row, then `rest`."""
    first, *others = tiles
    row = (Row(tuple(others[:3])),) if others else ()
    return (Hero(first), *row, *rest)


def change(now: int, before: int | None) -> float | None:
    """The percent `now` differs from `before`; None when `before` is unknown or zero."""
    if not before:
        return None
    return (now - before) * 100 / before


def share(part: int, whole: int) -> float:
    """`part` of `whole` as 0..1; 0 when the whole is empty."""
    return part / whole if whole > 0 else 0.0
