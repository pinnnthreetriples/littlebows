"""The shapes of the game's API as the game gets them (prototypes/minigames-next/server.schema.json), and
the check of the real answers against them: it does see a difference. After a change of
services/games/shapes: `UPDATE_SERVER_SCHEMA=1 uv run pytest tests/webapp/test_server_schema.py`, then
`npm run types:server` in prototypes/minigames-next."""

import os
from typing import Any

import pytest

from shop_bot.services.games.shapes import STRICT
from tests.webapp.contract_shapes import SCHEMA, SHAPES, check, check_answer, schema

WINDOW = {
    "min": 100,
    "available": 0,
    "need_deposit": False,
    "wager_left": 0,
    "wager_tries": 0,
    "pending": 0,
}
SPIN = {
    "spin_id": 1,
    "prize_id": 7,
    "index": 6,
    "stars": 10,
    "keys": 0,
    "stars_balance": 40,
    "withdraw": WINDOW,
}


def test_the_schema_is_made_of_the_shapes() -> None:
    if os.environ.get("UPDATE_SERVER_SCHEMA"):
        SCHEMA.write_text(schema(), encoding="utf-8", newline="\n")
    assert SCHEMA.read_text(encoding="utf-8") == schema(), (
        "server.schema.json is not of these shapes: UPDATE_SERVER_SCHEMA=1 uv run pytest "
        "tests/webapp/test_server_schema.py, then npm run types:server in prototypes/minigames-next"
    )


def test_every_shape_is_strict() -> None:
    """One without STRICT would let a field nobody described through."""
    loose = [n for n, one in SHAPES.items() if getattr(one, "__pydantic_config__", None) != STRICT]
    assert SHAPES and not loose


def test_the_right_answer_fits() -> None:
    check(SPIN, "RoomSpin")


@pytest.mark.parametrize(
    ("change", "problem"),
    [
        ({"extra": 1}, r"RoomSpin\.extra: Extra inputs"),
        ({"stars": "10"}, r"RoomSpin\.stars: Input should be a valid integer"),
        ({"stars": True}, r"RoomSpin\.stars: Input should be a valid integer"),
        ({"stars": None}, r"RoomSpin\.stars: Input should be a valid integer"),
        ({"withdraw": WINDOW | {"extra": 1}}, r"RoomSpin\.withdraw\.extra: Extra inputs"),
        (
            {"withdraw": WINDOW | {"min": "100"}},
            r"RoomSpin\.withdraw\.min: Input should be a valid integer",
        ),
    ],
)
def test_a_field_nobody_described_or_of_another_type_is_seen(
    change: dict[str, Any], problem: str
) -> None:
    with pytest.raises(AssertionError, match=problem):
        check(SPIN | change, "RoomSpin")


def test_a_missing_field_is_seen() -> None:
    window = {key: value for key, value in WINDOW.items() if key != "wager_left"}
    with pytest.raises(AssertionError, match=r"RoomSpin\.withdraw\.wager_left: Field required"):
        check(SPIN | {"withdraw": window}, "RoomSpin")


def test_an_item_of_a_list_is_named_by_its_place() -> None:
    page = {"items": [{"id": 5, "kind": "win", "amount": 1, "at": ""}], "next": None}
    with pytest.raises(AssertionError, match=r"HistoryPage\.items\.0\.id: Input should be a valid"):
        check(page, "HistoryPage")


def test_a_call_of_the_game_is_checked_by_the_shape_it_names() -> None:
    check_answer(
        {"amount": 500, "stars_balance": 0, "stars_out": 0, "withdraw": WINDOW}, "/api/withdraw"
    )
    check(
        {"status": "new", "amount": 500, "stars_balance": 100, "stars_out": 0, "withdraw": WINDOW},
        "WithdrawStatus",
    )
    with pytest.raises(AssertionError, match="the game asks for no /api/none"):
        check_answer({}, "/api/none")
