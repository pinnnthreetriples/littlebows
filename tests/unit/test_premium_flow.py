"""Buying a premium video with Stars: the invoice, the hold at pre-checkout, the payment, the video."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.discord_ui.layout import parse_custom_id
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.pay_screen import payment_screen
from shop_bot.services.premium_hold import GONE, SOLD_OUT
from shop_bot.services.stars import checkout_verdict
from tests.handlers.harness import TEST_TOKEN
from tests.unit.premium_shop import known, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, orders, recording_bot, row

BUYER, OTHER = 901, 902
BOTH = Settings(
    bot_token=TEST_TOKEN,
    cryptobot_token="cb",  # noqa: S106 - fake test token
    cryptobot_api_base="https://cb.test/api",
)


async def _open(maker: async_sessionmaker, user_id: int, offer_id: int) -> int:
    async with maker() as session:
        uow = Uow(session)
        found = await open_invoice(
            uow, CONFIG, user_id, "premium", offer_id, "stars", recording_bot()
        )
        return found.id


async def _refused(maker: async_sessionmaker, user_id: int, offer_id: int) -> str:
    """Why a Stars invoice for the offer cannot be opened."""
    async with maker() as session:
        with pytest.raises(Notice) as caught:
            await open_invoice(
                Uow(session), CONFIG, user_id, "premium", offer_id, "stars", recording_bot()
            )
    return str(caught.value)


async def _verdict(maker: async_sessionmaker, user_id: int, invoice_id: int, stars: int = 160):
    async with maker() as session:
        return await checkout_verdict(Uow(session), user_id, f"inv-{invoice_id}", "XTR", stars)


async def _count(maker: async_sessionmaker, model) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def test_an_open_invoice_holds_nothing_the_pre_checkout_holds_and_payment_sells(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=2)
    number = await _open(sessionmaker, BUYER, offer_id)
    assert await purchases(sessionmaker, offer_id) == []  # open invoices never hold the edition
    assert (await row(sessionmaker, number)).stars == 160
    assert await _verdict(sessionmaker, BUYER, number) is None
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "held")]
    assert await pay(sessionmaker, number) is not None
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "sold")]
    (order,) = await orders(sessionmaker, BUYER)
    assert (order.source, order.total_cents, order.content) == (
        "premium",
        200,
        "https://t.me/c/3333333333/7",
    )
    done = await row(sessionmaker, number)
    assert (done.order_id, done.status) == (order.id, "delivering")


async def test_the_exact_premium_file_is_queued_and_nothing_else_is_given(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=2)
    number = await _open(sessionmaker, BUYER, offer_id)
    assert await _verdict(sessionmaker, BUYER, number) is None
    await pay(sessionmaker, number)
    async with sessionmaker() as session:
        (queued,) = (await session.scalars(select(VideoDelivery))).all()
        (issued,) = (await session.scalars(select(VideoIssue))).all()
    assert (queued.url, queued.file_id) == ("https://t.me/c/3333333333/7", "file-7")
    assert issued.user_id == BUYER


async def test_a_price_changed_while_the_invoice_is_open_keeps_the_old_price(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=2)
    number = await _open(sessionmaker, BUYER, offer_id)
    async with sessionmaker() as session:
        found = await session.get(PremiumOffer, offer_id)
        assert found is not None
        found.price_stars, found.price_cents = 500, 900
        await session.commit()
    assert await _verdict(sessionmaker, BUYER, number, stars=500) is not None  # the new price
    assert await _verdict(sessionmaker, BUYER, number, stars=160) is None  # the old one holds
    await pay(sessionmaker, number)
    assert (await orders(sessionmaker, BUYER))[0].total_cents == 200
    fresh = await _open(sessionmaker, OTHER, offer_id)
    assert (await row(sessionmaker, fresh)).stars == 500


async def test_the_last_copy_is_refused_to_the_second_payer_and_he_is_not_charged(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    first = await _open(sessionmaker, BUYER, offer_id)
    second = await _open(sessionmaker, OTHER, offer_id)
    assert await _verdict(sessionmaker, BUYER, first) is None
    assert await _verdict(sessionmaker, OTHER, second) == SOLD_OUT
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "held")]


async def test_a_sold_out_edition_cannot_even_open_an_invoice(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=1)
    first = await _open(sessionmaker, BUYER, offer_id)
    assert await _verdict(sessionmaker, BUYER, first) is None
    await pay(sessionmaker, first)
    assert await _refused(sessionmaker, OTHER, offer_id) == SOLD_OUT


async def test_the_switch_stops_new_holds_but_a_held_or_paid_copy_is_still_given(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=3)
    held = await _open(sessionmaker, BUYER, offer_id)
    waiting = await _open(sessionmaker, OTHER, offer_id)
    assert await _verdict(sessionmaker, BUYER, held) is None
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_sales", "0")
        await uow.commit()
    assert await _verdict(sessionmaker, OTHER, waiting) == GONE
    assert await _refused(sessionmaker, 903, offer_id) == GONE
    assert await pay(sessionmaker, held) is not None  # the held copy is delivered
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "sold")]


async def test_hiding_an_offer_keeps_the_copies_held_and_paid_but_stops_new_holds(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=3)
    held, late = (
        await _open(sessionmaker, BUYER, offer_id),
        await _open(sessionmaker, OTHER, offer_id),
    )
    assert await _verdict(sessionmaker, BUYER, held) is None
    async with sessionmaker() as session:
        found = await session.get(PremiumOffer, offer_id)
        assert found is not None
        found.status = "hidden"
        await session.commit()
    assert await _verdict(sessionmaker, OTHER, late) == GONE
    assert await pay(sessionmaker, held) is not None
    assert len(await orders(sessionmaker, BUYER)) == 1


async def test_a_premium_purchase_does_not_count_as_an_ordinary_video_sale(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    number = await _open(sessionmaker, BUYER, offer_id)
    assert await _verdict(sessionmaker, BUYER, number) is None
    await pay(sessionmaker, number)
    async with sessionmaker() as session:
        assert await Uow(session).videos.sold() == (0, 0)
    assert await _count(sessionmaker, Order) == 1


async def test_the_payment_screen_offers_both_methods_and_no_promo_code(
    sessionmaker: async_sessionmaker,
) -> None:
    offer_id = await offer(sessionmaker, stock=2)
    await known(sessionmaker, BUYER)
    async with sessionmaker() as session:
        screen = await payment_screen(
            Uow(session), BOTH, recording_bot(), BUYER, "premium", offer_id, False
        )
    shown = [parse_custom_id(b.callback) for r in screen.rows for b in r if b.callback]
    assert [found[1] for found in shown if found] == ["pay_stars", "pay_crypto", "pay_back"]
    assert "160" in screen.text and "Эксклюзив 7" in screen.text
