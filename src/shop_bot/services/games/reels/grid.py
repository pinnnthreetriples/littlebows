"""The 4×4 picture of a spin of «Барабаны», built after the prize is drawn so that it shows exactly
that prize: a player must never see a line that did not pay. Pure: the randomness is passed in.

A line is one of PATHS: the row it takes on each reel, left to right. It pays with the same symbol on
its first 3 reels or on all 4, always from the first reel. A prize of one line may take any path;
one of two lines takes two straight ones that do not touch (side by side they would make a third).

The winning cells are placed first, then every other cell, one by one, takes a random symbol among
those that complete with the cells already there neither another line, nor three alike further along a
line's path (reels 2 to 4: they look like a win and pay nothing), nor any three in a row across, down or
diagonally. The reels are filled in the order 2, 3, 4, 1. This always finds a symbol, so there is no
retrying: a set of three cells forbids at most the one symbol its other two share, and in this order no
cell is ever forbidden more than 6 of the 8 (test_reels_grid.py counts them for every winning place)."""

import random
from dataclasses import dataclass

SIZE = 4
# Permanent ids that say nothing of the pictures, which are the page's own (the owner's names: names.py).
SYMBOLS: tuple[str, ...] = ("s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8")
LENGTHS, ROWS = (3, 4), (1, 2)  # what a prize may show
Grid = list[list[str]]  # 4 rows of 4, top to bottom, left to right
Cell = tuple[int, int]  # row, column
Path = tuple[int, int, int, int]  # the row on each reel

STRAIGHT: tuple[Path, ...] = ((0, 0, 0, 0), (1, 1, 1, 1), (2, 2, 2, 2), (3, 3, 3, 3))
PATHS: tuple[Path, ...] = (
    *STRAIGHT,
    (0, 1, 2, 3),
    (3, 2, 1, 0),
    (1, 0, 0, 1),
    (2, 3, 3, 2),
    (1, 2, 1, 2),
    (2, 1, 2, 1),
)
_APART = tuple((a, b) for a in STRAIGHT for b in STRAIGHT if b[0] - a[0] > 1)

_STEPS = ((0, 1), (1, 0), (1, 1), (1, -1))  # across, down and the two diagonals
_THREES: frozenset[frozenset[Cell]] = frozenset(
    frozenset((row + i * down, col + i * right) for i in range(3))
    for down, right in _STEPS
    for row in range(SIZE)
    for col in range(SIZE)
    if 0 <= row + 2 * down < SIZE and 0 <= col + 2 * right < SIZE
) | {
    frozenset((path[col], col) for col in reels)
    for path in PATHS
    for reels in ((0, 1, 2), (1, 2, 3))
}
_THROUGH: dict[Cell, tuple[frozenset[Cell], ...]] = {
    (row, col): tuple(three - {(row, col)} for three in _THREES if (row, col) in three)
    for col in (1, 2, 3, 0)  # the order the cells are filled in
    for row in range(SIZE)
}


@dataclass(frozen=True)
class Line:
    path: Path
    length: int  # how many reels from the first show the symbol


def _winning(length: int, rows: int, rng: random.Random) -> tuple[Path, ...]:
    if length not in LENGTHS or rows not in ROWS:
        raise ValueError(f"no such winning line: {length} in {rows} rows")
    return (rng.choice(PATHS),) if rows == 1 else rng.choice(_APART)


def _taken(cells: dict[Cell, str], cell: Cell) -> set[str]:
    """The symbols that would make three in a line at `cell`."""
    shared = [{cells.get(other) for other in others} for others in _THROUGH[cell]]
    return {symbol for found in shared if len(found) == 1 for symbol in found if symbol}


# High-value symbols (video, discount, jackpot) that tease on reels 1-2 during some losing spins
_TEASE_SYMBOLS: tuple[str, ...] = ("s8", "s8", "s6", "s4")
_TEASE_CHANCE = 0.28


def grid(symbol: str | None, length: int, rows: int, rng: random.Random) -> Grid:
    """A picture with `symbol` on exactly `rows` lines, `length` long, and no other line. Without
    a symbol it is a losing picture, and `length` and `rows` mean nothing."""
    paths: tuple[Path, ...] = ()
    if symbol is not None:
        if symbol not in SYMBOLS:
            raise ValueError(f"no such winning line: {symbol!r}")
        paths = _winning(length, rows, rng)
    cells = {(path[col], col): symbol for path in paths for col in range(length) if symbol}
    # Some losing spins place a 2-reel high-value near-miss on a valid path (col 2 cannot match it
    # because `_taken` forbids completing any 3-in-a-line).
    if symbol is None and rng.random() < _TEASE_CHANCE:
        tease_path = rng.choice(PATHS)
        tease_sym = rng.choice(_TEASE_SYMBOLS)
        cells[(tease_path[0], 0)] = tease_sym
        cells[(tease_path[1], 1)] = tease_sym
    # where a line of 3 would go on: its own symbol there would make it a line of 4
    ends = {(path[3], 3) for path in paths if length < SIZE}
    for cell in _THROUGH:
        if cell not in cells:
            taken = _taken(cells, cell) | ({symbol} if cell in ends else set())
            cells[cell] = rng.choice([s for s in SYMBOLS if s not in taken])
    return [[cells[row, col] for col in range(SIZE)] for row in range(SIZE)]


def lines(grid: Grid) -> list[Line]:
    """The lines the picture pays for, in the order of PATHS."""
    found = []
    for path in PATHS:
        shown = [grid[row][col] for col, row in enumerate(path)]
        length = next((i for i, symbol in enumerate(shown) if symbol != shown[0]), SIZE)
        if length >= min(LENGTHS):
            found.append(Line(path, length))
    return found
