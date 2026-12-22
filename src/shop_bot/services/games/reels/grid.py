"""The 4×4 picture of a spin of «Барабаны», built after the prize is drawn so that it shows exactly
that prize: a player must never see a line that did not pay. Pure: the randomness is passed in.

The winning cells are placed first, then every other cell, one by one, takes a random symbol among
those that complete no three in a line with the cells already there. This always finds one, so
there is no retrying: a three-cell window forbids at most one symbol (the one its other two cells
share), a cell of a 4×4 field lies in at most 7 such windows (2 across, 2 down, 3 diagonal) and
there are 8 symbols. The winning cells alone span at most two rows, so they make no line down or
diagonally by themselves."""

import random
from itertools import groupby

SIZE = 4
SYMBOLS: tuple[str, ...] = ("horse", "masks", "key", "bird", "seven", "rose", "fan", "gramophone")
LENGTHS, ROWS = (3, 4), (1, 2)  # what a prize may show
Grid = list[list[str]]  # 4 rows of 4, top to bottom, left to right
Cell = tuple[int, int]  # row, column

_STEPS = ((0, 1), (1, 0), (1, 1), (1, -1))  # across, down and the two diagonals
_WINDOWS: tuple[tuple[Cell, ...], ...] = tuple(
    tuple((row + i * down, col + i * right) for i in range(3))
    for down, right in _STEPS
    for row in range(SIZE)
    for col in range(SIZE)
    if 0 <= row + 2 * down < SIZE and 0 <= col + 2 * right < SIZE
)
_THROUGH: dict[Cell, tuple[tuple[Cell, ...], ...]] = {
    (row, col): tuple(w for w in _WINDOWS if (row, col) in w)
    for row in range(SIZE)
    for col in range(SIZE)
}


def _winning(symbol: str, length: int, rows: int, rng: random.Random) -> dict[Cell, str]:
    """The cells of the winning lines: each chosen row gets its own start."""
    if symbol not in SYMBOLS or length not in LENGTHS or rows not in ROWS:
        raise ValueError(f"no such winning line: {symbol!r} × {length} in {rows} rows")
    cells: dict[Cell, str] = {}
    for row in rng.sample(range(SIZE), rows):
        start = rng.randrange(SIZE - length + 1)
        cells.update({(row, col): symbol for col in range(start, start + length)})
    return cells


def _taken(cells: dict[Cell, str], cell: Cell) -> set[str]:
    """The symbols that would make three in a line at `cell`."""
    taken: set[str] = set()
    for window in _THROUGH[cell]:
        first, second = (cells.get(other) for other in window if other != cell)
        if first is not None and first == second:
            taken.add(first)
    return taken


def grid(symbol: str | None, length: int, rows: int, rng: random.Random) -> Grid:
    """A picture with `symbol` standing `length` in a row across, in exactly `rows` rows, and no
    other line of three or more in any direction. Without a symbol it is a losing picture, and
    `length` and `rows` mean nothing."""
    cells = {} if symbol is None else _winning(symbol, length, rows, rng)
    for cell in _THROUGH:
        if cell not in cells:
            taken = _taken(cells, cell)
            cells[cell] = rng.choice([s for s in SYMBOLS if s not in taken])
    return [[cells[row, col] for col in range(SIZE)] for row in range(SIZE)]


def lines(grid: Grid) -> list[tuple[str, int]]:
    """Every maximal run of three or more across, as (symbol, length), top to bottom."""
    runs = [(symbol, len(list(same))) for row in grid for symbol, same in groupby(row)]
    return [run for run in runs if run[1] >= 3]
