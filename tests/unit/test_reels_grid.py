import random
from collections import Counter

import pytest

from shop_bot.services.games.reels.grid import SIZE, SYMBOLS, Grid, grid, lines

SEEDS = 150


def seeded(seed: int) -> random.Random:
    return random.Random(seed)  # noqa: S311 - a fixed seed makes the draws repeatable in tests


def _runs(picture: Grid) -> list[tuple[str, str, int, int]]:
    """Every maximal run of 3+ in all four directions, as (direction, symbol, length, row). Written
    apart from the code under test."""
    found = []
    steps = {"across": (0, 1), "down": (1, 0), "falling": (1, 1), "rising": (1, -1)}
    cells = {(r, c): picture[r][c] for r in range(SIZE) for c in range(SIZE)}
    for name, (down, right) in steps.items():
        for (row, col), symbol in cells.items():
            if cells.get((row - down, col - right)) == symbol:
                continue  # not the start of the run
            length = 1
            while cells.get((row + length * down, col + length * right)) == symbol:
                length += 1
            if length >= 3:
                found.append((name, symbol, length, row))
    return found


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
        runs = _runs(picture)
        assert [run[:3] for run in runs] == [("across", symbol, length)] * rows, picture
        assert len({run[3] for run in runs}) == rows
        assert lines(picture) == [(symbol, length)] * rows


def test_a_losing_picture_has_no_line_at_all() -> None:
    for seed in range(SEEDS * 20):
        picture = grid(None, 3, 1, seeded(seed))
        _check_shape(picture)
        assert _runs(picture) == [], picture
        assert lines(picture) == []


def test_the_winning_lines_land_everywhere() -> None:
    rng = seeded(11)
    places = Counter()
    for _ in range(600):
        picture = grid("key", 3, 1, rng)
        row = next(r for r in range(SIZE) if picture[r].count("key") >= 3)
        start = 0 if picture[row][:3] == ["key"] * 3 else 1
        places[row, start] += 1
    assert set(places) == {(row, start) for row in range(SIZE) for start in (0, 1)}


@pytest.mark.parametrize(
    ("symbol", "length", "rows"),
    [("joker", 3, 1), ("", 3, 1), ("key", 2, 1), ("key", 5, 1), ("key", 3, 0), ("key", 3, 3)],
)
def test_a_line_outside_the_bounds_is_refused(symbol: str, length: int, rows: int) -> None:
    with pytest.raises(ValueError, match="no such winning line"):
        grid(symbol, length, rows, seeded(1))


def test_lines_reads_maximal_runs_from_the_top() -> None:
    picture = [
        ["key", "key", "key", "key"],
        ["fan", "fan", "rose", "rose"],
        ["rose", "bird", "bird", "bird"],
        ["key", "fan", "rose", "bird"],
    ]
    assert lines(picture) == [("key", 4), ("bird", 3)]
