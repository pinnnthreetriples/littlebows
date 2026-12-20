import pytest

from shop_bot.services import layout


def test_to_grid_orders_by_row_then_place() -> None:
    items = [(3, 1, 1), (1, 0, 1), (2, 0, 0), (4, 1, 0)]
    assert layout.to_grid(items) == [[2, 1], [4, 3]]


def test_positions_numbers_rows_and_places_from_zero() -> None:
    assert layout.positions([[7, 8], [9]]) == {7: (0, 0), 8: (0, 1), 9: (1, 0)}


def test_move_in_row_swaps_with_the_neighbour() -> None:
    assert layout.move_in_row([[1, 2, 3]], 2, 1) == [[1, 3, 2]]
    assert layout.move_in_row([[1, 2, 3]], 2, -1) == [[2, 1, 3]]


def test_move_in_row_stays_at_the_row_edge() -> None:
    grid = [[1, 2]]
    assert layout.move_in_row(grid, 1, -1) == grid
    assert layout.move_in_row(grid, 2, 1) == grid


def test_move_in_row_does_not_change_the_given_grid() -> None:
    grid = [[1, 2]]
    layout.move_in_row(grid, 1, 1)
    assert grid == [[1, 2]]


def test_join_prev_puts_the_button_at_the_end_of_the_row_above() -> None:
    assert layout.join_prev([[1], [2, 3]], 2) == [[1, 2], [3]]


def test_join_prev_drops_the_row_it_emptied() -> None:
    assert layout.join_prev([[1], [2], [3]], 2) == [[1, 2], [3]]


def test_join_prev_leaves_the_first_row() -> None:
    grid = [[1, 2], [3]]
    assert layout.join_prev(grid, 2) == grid


def test_split_out_makes_a_row_of_its_own_below() -> None:
    assert layout.split_out([[1, 2, 3], [4]], 2) == [[1, 3], [2], [4]]


def test_split_out_leaves_a_lone_button() -> None:
    grid = [[1], [2, 3]]
    assert layout.split_out(grid, 1) == grid


def test_an_unknown_button_is_a_key_error() -> None:
    with pytest.raises(KeyError):
        layout.split_out([[1]], 9)
