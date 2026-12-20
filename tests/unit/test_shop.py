import pytest

from shop_bot.services.pricing import parse_amounts, parse_money, usd


def test_helpers() -> None:
    assert parse_amounts("500, 1000") == (500, 1000)
    with pytest.raises(ValueError, match="положительными"):
        parse_amounts("0")
    for word in ("много", "1, два", "-1"):  # the admin sees this text: no Python error in it
        with pytest.raises(ValueError, match="^Суммы должны быть положительными"):
            parse_amounts(word)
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
