import pytest

from shop_bot.services.pricing import Promo, make_quote, parse_amounts, parse_money, usd


def test_quote_applies_percent_and_fixed_promo() -> None:
    assert make_quote(1000, Promo("A", "percent", 15)).total == 850
    assert make_quote(1000, Promo("B", "fixed", 3)).total == 700
    assert make_quote(1000, Promo("C", "fixed", 50)).total == 0
    assert make_quote(1000, None).discount == 0


def test_helpers() -> None:
    assert parse_amounts("500, 1000") == (500, 1000)
    with pytest.raises(ValueError, match="положительными"):
        parse_amounts("0")
    assert parse_money("12") == 1200 and parse_money("$9,99") == 999
    with pytest.raises(ValueError):
        parse_money("1.234")


def test_prices_are_shown_in_dollars_only() -> None:
    assert usd(1250) == "$12.50"
    assert usd(300000) == "$3 000"


@pytest.mark.parametrize("raw", ["nan", "inf", "Infinity", "sNaN", "1e999999"])
def test_parse_money_rejects_non_finite_numbers(raw: str) -> None:
    with pytest.raises(ValueError):
        parse_money(raw)
