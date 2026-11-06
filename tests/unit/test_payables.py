"""The common payment flow's building blocks: the button argument, prices, the discount place."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import payables
from shop_bot.services.errors import Notice
from shop_bot.services.payables import Discount, Payable, pay_arg, price_of, take_off, unpack_arg
from shop_bot.services.purchases import BY_CODE, KINDS, kind_by_code
from shop_bot.services.videos import KIND as VIDEOS
from shop_bot.services.videos import quote
from tests.unit.stars_fakes import archive


def test_the_button_argument_carries_the_kind_and_the_item() -> None:
    arg = pay_arg(VIDEOS, 50)
    assert unpack_arg(arg) == (VIDEOS.code, 50)
    assert unpack_arg(pay_arg(VIDEOS, payables.ITEM_SPAN - 1)) == (
        VIDEOS.code,
        payables.ITEM_SPAN - 1,
    )
    assert arg < 2**63  # a callback argument must fit an SQLite integer


def test_every_kind_has_its_own_code() -> None:
    assert len(BY_CODE) == len(KINDS) and all(kind.key == key for key, kind in KINDS.items())
    assert kind_by_code(VIDEOS.code) is VIDEOS
    with pytest.raises(Notice):
        kind_by_code(999)


@pytest.mark.parametrize(
    ("amount", "percent", "left"),
    [(100, 0, 100), (100, 10, 90), (80, 25, 60), (99, 10, 90), (1, 50, 1), (100, 100, 0)],
)
def test_a_discount_is_a_percent_taken_off(amount: int, percent: int, left: int) -> None:
    assert take_off(amount, percent) == left


async def test_a_video_is_priced_in_stars_and_in_dollars(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        payable = await quote(uow, 5)
        assert (payable.kind, payable.item, payable.cents, payable.stars) == ("video", 5, 500, 400)
        price = await price_of(uow, 1, payable)
        assert (price.cents, price.stars, price.discount) == (500, 400, Discount())
        await uow.settings.set("video_price_cents", "250")
        await uow.settings.set("video_price_stars", "30")
        again = await quote(uow, 2)
        assert (again.cents, again.stars) == (500, 60)


async def test_the_discount_place_takes_the_percent_off_both_prices(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def promo(_uow: Uow, _user_id: int, _payable: Payable) -> Discount:
        return Discount(percent=25, code="SALE")

    monkeypatch.setattr(payables, "discount_for", promo)
    payable = Payable("video", 1, "t", "d", cents=200, stars=160)
    async with sessionmaker() as session:
        price = await price_of(Uow(session), 1, payable)
    assert (price.cents, price.stars, price.discount.code) == (150, 120, "SALE")
