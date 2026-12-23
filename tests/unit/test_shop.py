import pytest

from shop_bot.services.pricing import parse_amounts, usd


def test_helpers() -> None:
    assert parse_amounts("500, 1000") == (500, 1000)
    with pytest.raises(ValueError, match="положительными"):
        parse_amounts("0")
    for word in ("много", "1, два", "-1"):  # the admin sees this text: no Python error in it
        with pytest.raises(ValueError, match="^Суммы должны быть положительными"):
            parse_amounts(word)


def test_prices_are_shown_in_dollars_only() -> None:
    assert usd(1250) == "$12.50"
    assert usd(300000) == "$3 000"
