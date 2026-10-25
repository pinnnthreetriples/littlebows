from datetime import datetime

import pytest

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.money import Money
from shop_bot.services.pricing import Promo, make_quote, parse_amounts, parse_money, percent_of
from shop_bot.services.shop import buy, refund

NOW = datetime(2026, 10, 25, 12, 0)


async def _buyer(uow: Uow, balance: int, promo: str | None = None) -> User:
    user = User(id=77, balance_cents=balance, promo_code=promo)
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
    assert percent_of(2000, 5) == 100
    assert parse_amounts("500, 1000") == (500, 1000)
    with pytest.raises(ValueError, match="положительными"):
        parse_amounts("0")
    assert parse_money("12") == 1200 and parse_money("$9,99") == 999
    with pytest.raises(ValueError):
        parse_money("1.234")


def test_money_shows_dollars_and_roubles() -> None:
    assert Money(92.5)(1250) == "$12.50 (≈ 1 156 ₽)"
    assert Money(None)(300000) == "$3 000"


async def test_buy_takes_one_stock_item(uow: Uow) -> None:
    await _buyer(uow, 1000)
    order = await buy(uow, 77, 1, NOW)
    assert (order.status, order.content, order.total_cents) == ("delivered", "DEMO-1-1", 100)
    assert await uow.catalog.stock_left(1) == 2
    assert await _balance(uow) == 900


async def test_buy_without_money_changes_nothing(uow: Uow) -> None:
    await _buyer(uow, 50)
    with pytest.raises(Notice, match="Недостаточно средств"):
        await buy(uow, 77, 1, NOW)
    assert await uow.catalog.stock_left(1) == 3
    assert await uow.orders.for_user(77) == []


async def test_promo_is_spent_with_purchase(uow: Uow) -> None:
    uow.add(PromoCode(code="HALF", kind="percent", value=50))
    await _buyer(uow, 1000, promo="HALF")
    order = await buy(uow, 77, 2, NOW)
    assert (order.status, order.discount_cents, order.total_cents) == ("pending", 100, 100)
    promo = await uow.promos.by_code("half")
    user = await uow.users.get(77)
    assert promo is not None and promo.uses == 1
    assert user is not None and user.promo_code is None


async def test_refund_happens_once(uow: Uow) -> None:
    await _buyer(uow, 1000)
    order = await buy(uow, 77, 2, NOW)
    assert await refund(uow, order) is True
    assert await refund(uow, order) is False
    assert await _balance(uow) == 1000


@pytest.mark.parametrize("raw", ["nan", "inf", "Infinity", "sNaN", "1e999999"])
def test_parse_money_rejects_non_finite_numbers(raw: str) -> None:
    with pytest.raises(ValueError):
        parse_money(raw)
