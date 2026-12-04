"""Real concurrency on the production engine (a file SQLite in WAL mode): the last copy goes to one
buyer, the edition is never oversold, a buyer never holds two copies, a payment is given once."""

import asyncio

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import deliver, mark_paid
from shop_bot.services.premium_hold import HELD_BY_YOU, OWNED, SOLD_OUT
from shop_bot.services.stars import checkout_verdict
from tests.unit.premium_shop import expire_holds, hold, invoices_for, known, offer, purchases

WAIT = 10


async def _live(maker: async_sessionmaker, offer_id: int) -> int:
    async with maker() as session:
        stmt = select(func.count()).where(
            PremiumPurchase.offer_id == offer_id, PremiumPurchase.status.in_(("held", "sold"))
        )
        return int(await session.scalar(stmt) or 0)


async def _verdict(maker: async_sessionmaker, user_id: int, invoice_id: int) -> str | None:
    async with maker() as session:
        return await checkout_verdict(Uow(session), user_id, f"inv-{invoice_id}", "XTR", 160)


async def test_two_buyers_of_the_last_copy_get_one_hold(filedb: async_sessionmaker):
    offer_id = await offer(filedb, stock=1)
    first, second = await invoices_for(filedb, offer_id, 601, 602)
    outcomes = await asyncio.wait_for(
        asyncio.gather(hold(filedb, first), hold(filedb, second)), WAIT
    )
    assert sorted(outcome or "" for outcome in outcomes) == ["", SOLD_OUT]
    assert await _live(filedb, offer_id) == 1


async def test_twenty_five_buyers_of_an_edition_of_ten_never_oversell_it(
    filedb: async_sessionmaker,
):
    offer_id = await offer(filedb, stock=10)
    users = list(range(700, 725))
    await known(filedb, *users)
    numbers = await invoices_for(filedb, offer_id, *users)
    outcomes = await asyncio.wait_for(
        asyncio.gather(*(hold(filedb, number) for number in numbers)), WAIT
    )
    assert sum(outcome is None for outcome in outcomes) == 10
    assert all(outcome in (None, SOLD_OUT) for outcome in outcomes)
    assert await _live(filedb, offer_id) == 10


async def test_a_buyer_tapping_everywhere_at_once_holds_one_copy(filedb: async_sessionmaker):
    offer_id = await offer(filedb, stock=5)
    numbers = await invoices_for(filedb, offer_id, 801, 801, 801, 801, 801)
    await asyncio.wait_for(asyncio.gather(*(hold(filedb, number) for number in numbers)), WAIT)
    assert await purchases(filedb, offer_id) == [(801, "held")]


async def test_two_pre_checkouts_for_the_last_copy_let_exactly_one_through(
    filedb: async_sessionmaker,
):
    offer_id = await offer(filedb, stock=1)
    first, second = await invoices_for(filedb, offer_id, 611, 612)
    verdicts = await asyncio.wait_for(
        asyncio.gather(_verdict(filedb, 611, first), _verdict(filedb, 612, second)), WAIT
    )
    assert sorted(verdict or "" for verdict in verdicts) == ["", SOLD_OUT]
    assert await _live(filedb, offer_id) == 1


async def test_a_payment_delivered_by_two_workers_makes_one_order(filedb: async_sessionmaker):
    offer_id = await offer(filedb, stock=3)
    (number,) = await invoices_for(filedb, offer_id, 621)
    assert await hold(filedb, number) is None
    async with filedb() as session:
        uow = Uow(session)
        assert await mark_paid(uow, number)
        await uow.commit()

    async def worker():
        async with filedb() as session:
            return await deliver(Uow(session), number)

    results = await asyncio.wait_for(asyncio.gather(worker(), worker(), worker()), WAIT)
    assert sum(result is not None for result in results) == 1
    async with filedb() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 1
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 1
    assert await purchases(filedb, offer_id) == [(621, "sold")]


async def test_the_hold_that_ended_and_its_copy_taken_leaves_exactly_one_sale(
    filedb: async_sessionmaker,
):
    """Both buyers pay: the first one's hold ended and the second one holds the copy now."""
    offer_id = await offer(filedb, stock=1)
    late, other = await invoices_for(filedb, offer_id, 631, 632)
    assert await hold(filedb, late) is None
    await expire_holds(filedb)
    assert await hold(filedb, other) is None

    async def pay(number: int):
        async with filedb() as session:
            uow = Uow(session)
            assert await mark_paid(uow, number)
            await uow.commit()
        async with filedb() as session:
            return await deliver(Uow(session), number)

    await asyncio.wait_for(asyncio.gather(pay(late), pay(other)), WAIT)
    states = sorted(status for _, status in await purchases(filedb, offer_id))
    assert states == ["refund_due", "sold"]


async def test_a_second_buyer_of_a_sold_out_edition_is_told_it_is_gone_or_owned(
    filedb: async_sessionmaker,
):
    offer_id = await offer(filedb, stock=1)
    first, again, other = await invoices_for(filedb, offer_id, 641, 641, 642)
    assert await hold(filedb, first) is None
    assert await hold(filedb, again) == HELD_BY_YOU  # a live hold is not taken over
    assert await hold(filedb, other) == SOLD_OUT
    async with filedb() as session:
        uow = Uow(session)
        assert await mark_paid(uow, first)
        await uow.commit()
        assert await deliver(uow, first) is not None
    third = (await invoices_for(filedb, offer_id, 641))[0]
    assert await hold(filedb, third) == OWNED
