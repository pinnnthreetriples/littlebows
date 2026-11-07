"""Moving one button of a screen: up and down move that button only, not its whole row."""

from shop_bot.services import layout

MENU = [[1, 2], [3, 4], [5, 6]]


def test_up_trades_places_with_the_button_above() -> None:
    assert layout.move_row(MENU, 3, -1) == [[3, 2], [1, 4], [5, 6]]


def test_down_trades_places_with_the_button_below() -> None:
    assert layout.move_row(MENU, 4, 1) == [[1, 2], [3, 6], [5, 4]]


def test_a_shorter_row_trades_its_last_button() -> None:
    assert layout.move_row([[1], [2, 3]], 3, -1) == [[3], [2, 1]]


def test_the_edge_rows_stay() -> None:
    assert layout.move_row(MENU, 1, -1) == MENU
    assert layout.move_row(MENU, 6, 1) == MENU
