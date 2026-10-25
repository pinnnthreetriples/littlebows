import pytest

from shop_bot.handlers.admin.settings import BY_KEY, parse_option
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import stars_for, stars_value


@pytest.mark.parametrize(
    ("cents", "price", "stars"),
    [
        (1000, "0.013", 770),  # 769.23 rounds up
        (130, "0.013", 100),  # exact, no float drift to 101
        (1000, "0.1", 100),
        (1, "0.013", 1),
        (1, "5", 1),  # never less than one star
        (100_000, "0.0137", 72_993),
    ],
)
def test_stars_round_up_exactly(cents: int, price: str, stars: int) -> None:
    assert stars_for(cents, price) == stars


@pytest.mark.parametrize(("raw", "saved"), [("0.013", "0.013"), ("0,02", "0.02"), (" 1 ", "1")])
def test_star_price_setting_accepts_positive_numbers(raw: str, saved: str) -> None:
    assert parse_option(BY_KEY["star_price_usd"], raw) == saved


@pytest.mark.parametrize("raw", ["0", "-0.01", "abc", "", "nan", "inf"])
def test_star_price_setting_rejects_the_rest(raw: str) -> None:
    with pytest.raises(Notice):
        parse_option(BY_KEY["star_price_usd"], raw)


@pytest.mark.parametrize(
    ("stars", "price", "cents"),
    [
        (770, "0.013", 1001),  # 10.01 exactly
        (77, "0.013", 100),  # 100.1 rounds down
        (1, "0.013", 1),
        (1, "0.001", 0),  # never rounds up to a cent the stars did not bring
        (72_992, "0.0137", 99_999),  # 999.9904 dollars
    ],
)
def test_stars_value_rounds_down_exactly(stars: int, price: str, cents: int) -> None:
    assert stars_value(stars, price) == cents
