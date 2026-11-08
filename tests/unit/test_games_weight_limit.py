"""A sector's weight reads as a percent: the bot and the Mini App take WEIGHT_MIN..WEIGHT_MAX."""

import pytest

from shop_bot.handlers.admin.game_ask import parse_weight
from shop_bot.services.errors import Notice
from shop_bot.services.games.editor import WEIGHT_MAX, WEIGHT_MIN
from shop_bot.webapp import admin_api


def test_the_limit_is_one_for_the_bot_and_the_mini_app() -> None:
    assert admin_api.WEIGHT == (WEIGHT_MIN, WEIGHT_MAX) == (1, 100)


@pytest.mark.parametrize("weight", [WEIGHT_MIN, (WEIGHT_MIN + WEIGHT_MAX) // 2, WEIGHT_MAX])
def test_a_weight_inside_the_limit_is_taken(weight: int) -> None:
    assert parse_weight(f" {weight} ") == weight


@pytest.mark.parametrize(
    "raw", [str(WEIGHT_MIN - 1), str(WEIGHT_MAX + 1), str(WEIGHT_MAX * 10), "-5", "abc", ""]
)
def test_any_other_weight_is_refused_with_the_limit_named(raw: str) -> None:
    with pytest.raises(Notice, match=f"от {WEIGHT_MIN} до {WEIGHT_MAX}"):
        parse_weight(raw)
