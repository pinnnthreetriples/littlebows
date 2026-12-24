"""The picture of a spin shows exactly the lines its prize pays for."""

import random
from collections import Counter
from itertools import product

import pytest

from shop_bot.services.games.reels import grid as grid_module
from shop_bot.services.games.reels.grid import (
    PATHS,
    SIZE,
    STRAIGHT,
    SYMBOLS,
    Grid,
    Line,
    grid,
    lines,
)

SEEDS = 150
# (first cell, step) of every three in a line across, down and diagonally
THREES = [
    [(row + i * down, col + i * right) for i in range(3)]
    for down, right in ((0, 1), (1, 0), (1, 1), (1, -1))
    for row, col in product(range(SIZE), repeat=2)
    if row + 2 * down < SIZE and 0 <= col + 2 * right < SIZE
]


def seeded(seed: int) -> random.Random:
    return random.Random(seed)  # noqa: S311 - a fixed seed makes the draws repeatable in tests


def _paid(picture: Grid) -> list[tuple[tuple[int, ...], int]]:
    """Every paying line. Written apart from the code under test."""
    found = []
    for path in PATHS:
        shown = "|".join(picture[path[col]][col] for col in range(SIZE)).split("|")
        if shown[0] == shown[1] == shown[2]:
            found.append((path, 4 if shown[3] == shown[0] else 3))
    return found


def _threes(picture: Grid) -> list[set[tuple[int, int]]]:
    return [set(t) for t in THREES if len({picture[row][col] for row, col in t}) == 1]


def _look_won(picture: Grid) -> list[set[tuple[int, int]]]:
    """Three alike along a line's path, from its first reel or from its second."""
    windows = [[(path[col], col) for col in range(at, at + 3)] for path in PATHS for at in (0, 1)]
    return [set(w) for w in windows if len({picture[row][col] for row, col in w}) == 1]


def _check_shape(picture: Grid) -> None:
    assert len(picture) == SIZE
    assert all(len(row) == SIZE and set(row) <= set(SYMBOLS) for row in picture)


@pytest.mark.parametrize("rows", [1, 2])
@pytest.mark.parametrize("length", [3, 4])
@pytest.mark.parametrize("symbol", SYMBOLS)
def test_a_winning_picture_shows_exactly_the_prize(symbol: str, length: int, rows: int) -> None:
    for seed in range(SEEDS):
        picture = grid(symbol, length, rows, seeded(seed))
        _check_shape(picture)
        paid = _paid(picture)
        assert [n for _, n in paid] == [length] * rows, picture
        assert {picture[path[0]][0] for path, _ in paid} == {symbol}
        assert lines(picture) == [Line(path, n) for path, n in paid]
        assert rows == 1 or all(path in STRAIGHT for path, _ in paid)
        won = {(path[col], col) for path, n in paid for col in range(n)}
        # nothing that looks won and is not
        assert all(three <= won for three in _threes(picture) + _look_won(picture)), picture


def test_a_losing_picture_has_no_line_at_all() -> None:
    for seed in range(SEEDS * 20):
        picture = grid(None, 3, 1, seeded(seed))
        _check_shape(picture)
        assert (_paid(picture), _threes(picture), lines(picture)) == ([], [], []), picture
        assert _look_won(picture) == [], picture


def test_the_winning_lines_land_on_every_path() -> None:
    rng = seeded(11)
    one, two = Counter(), Counter()
    for _ in range(600):
        one.update(path for path, _ in _paid(grid("s2", 3, 1, rng)))
        two[tuple(path[0] for path, _ in _paid(grid("s2", 4, 2, rng)))] += 1
    assert set(one) == set(PATHS) and len(PATHS) == 10
    assert set(two) == {(0, 2), (0, 3), (1, 3)}


def test_a_free_symbol_is_left_for_every_cell() -> None:
    """The bound the docstring of grid.py promises, whatever the randomness: the sets of three a
    cell completes, over every place of the winning cells, are fewer than the symbols."""
    places = [((path,), n) for path in PATHS for n in (3, 4)]
    places += [(pair, n) for pair in grid_module._APART for n in (3, 4)]
    worst = 0
    for paths, length in [*places, ((), 3)]:
        known = {(path[col], col) for path in paths for col in range(length)}
        ends = {(path[3], 3) for path in paths if length == 3}  # not the line's symbol there
        for cell, sets in grid_module._THROUGH.items():
            if cell not in known:
                worst = max(worst, sum(others <= known for others in sets) + (cell in ends))
                known.add(cell)
    assert worst == 6 < len(SYMBOLS)


@pytest.mark.parametrize(
    ("symbol", "length", "rows"),
    [("joker", 3, 1), ("", 3, 1), ("s2", 2, 1), ("s2", 5, 1), ("s2", 3, 0), ("s2", 3, 3)],
)
def test_a_line_outside_the_bounds_is_refused(symbol: str, length: int, rows: int) -> None:
    with pytest.raises(ValueError, match="no such winning line"):
        grid(symbol, length, rows, seeded(1))


def test_lines_start_only_at_the_first_reel() -> None:
    picture = [
        ["s2", "s2", "s2", "s2"],
        ["s6", "s6", "s5", "s5"],
        ["s5", "s3", "s3", "s3"],  # three, but not from the first reel
        ["s2", "s6", "s5", "s3"],
    ]
    assert lines(picture) == [Line((0, 0, 0, 0), 4)]
