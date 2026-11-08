"""A sector's weight reads as a percent: the bot and the Mini App take 1..100 and no more."""

import pytest

from shop_bot.handlers.admin.game_ask import parse_weight
from shop_bot.services.errors import Notice


@pytest.mark.parametrize("raw", ["1", " 50 ", "100"])
def test_a_weight_up_to_100_is_taken(raw: str) -> None:
    assert parse_weight(raw) == int(raw)


@pytest.mark.parametrize("raw", ["0", "101", "1000", "-5", "abc", ""])
def test_any_other_weight_is_refused(raw: str) -> None:
    with pytest.raises(Notice, match="от 1 до 100"):
        parse_weight(raw)
