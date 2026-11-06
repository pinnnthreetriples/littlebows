import pytest

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import Promo, make_quote, parse_amounts, parse_money, usd
from shop_bot.services.shop import refund
from shop_bot.services.videos import buy_videos


async def _buyer(uow: Uow, balance: int) -> User:
    user = User(id=77, balance_cents=balance)
    uow.add(user)
    await uow.flush()
    return user


async def _balance(uow: Uow) -> int:
    user = await uow.users.get(77)
    assert user is not None
    await uow.refresh(user)
    return user.balance_cents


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


async def test_buy_videos_takes_the_links_and_the_money(uow: Uow) -> None:
    await _buyer(uow, 1000)
    await uow.videos.add_links(["https://mega.nz/a", "https://mega.nz/b", "https://mega.nz/c"])
    order = await buy_videos(uow, 77, 2, 200)
    assert (order.status, order.total_cents) == ("delivered", 200)
    assert order.content.splitlines() == ["https://mega.nz/a", "https://mega.nz/b"]
    assert await uow.videos.bought_count(77) == 2
    assert await _balance(uow) == 800


async def test_buy_videos_without_money_changes_nothing(uow: Uow) -> None:
    await _buyer(uow, 50)
    await uow.videos.add_links(["https://mega.nz/a"])
    with pytest.raises(Notice, match="Недостаточно средств"):
        await buy_videos(uow, 77, 1, 100)
    assert await uow.videos.bought_count(77) == 0
    assert await uow.orders.for_user(77) == []


async def test_refund_happens_once(uow: Uow) -> None:
    await _buyer(uow, 1000)
    await uow.videos.add_links(["https://mega.nz/a"])
    order = await buy_videos(uow, 77, 1, 100)
    assert await refund(uow, order) is True
    assert await refund(uow, order) is False
    assert await _balance(uow) == 1000


@pytest.mark.parametrize("raw", ["nan", "inf", "Infinity", "sNaN", "1e999999"])
def test_parse_money_rejects_non_finite_numbers(raw: str) -> None:
    with pytest.raises(ValueError):
        parse_money(raw)
