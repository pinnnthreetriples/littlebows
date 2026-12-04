"""The copies of an edition: holds, sales, expiry, one copy per buyer, copies going back."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.premium_stock import Claim
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.unit.premium_shop import (
    hold,
    invoice,
    invoices_for,
    known,
    offer,
    pay,
    purchases,
)

A, B, C = 501, 502, 503


async def _claim(maker, offer_id, user_id, invoice_id, *, status="held", on_sale=True, ago=0):
    """A claim made `ago` minutes after now, as the clock of a later moment sees it."""
    now = utc_now() + timedelta(minutes=ago)
    expires = now + timedelta(minutes=10) if status == "held" else None
    async with maker() as session:
        uow = Uow(session)
        got = await uow.premium.claim(
            Claim(offer_id, user_id, invoice_id, status, expires, now, on_sale)
        )
        await uow.commit()
        return got


async def _left(maker, offer_id, ago=0) -> int:
    async with maker() as session:
        uow = Uow(session)
        found = await uow.premium.get(offer_id)
        assert found is not None
        return await uow.premium.left(found, utc_now() + timedelta(minutes=ago))


async def test_the_last_copy_goes_to_the_first_buyer_only(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=1)
    first, second = await invoices_for(sessionmaker, offer_id, A, B)
    assert await _claim(sessionmaker, offer_id, A, first)
    assert not await _claim(sessionmaker, offer_id, B, second)
    assert await purchases(sessionmaker, offer_id) == [(A, "held")]
    assert await _left(sessionmaker, offer_id) == 0


async def test_a_hold_that_ended_frees_its_copy_even_before_the_job_releases_it(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    first, second = await invoices_for(sessionmaker, offer_id, A, B)
    assert await _claim(sessionmaker, offer_id, A, first)
    assert await _left(sessionmaker, offer_id, ago=11) == 1
    assert await _claim(sessionmaker, offer_id, B, second, ago=11)
    assert await purchases(sessionmaker, offer_id) == [(A, "held"), (B, "held")]


async def _expires(maker, offer_id: int, user_id: int):
    async with maker() as session:
        copy = await Uow(session).premium.copy_of(offer_id, user_id)
        assert copy is not None
        return copy.invoice_id, copy.expires_at


async def test_a_live_hold_is_never_taken_over_or_extended_by_a_second_claim(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=3)
    stars, crypto = await invoices_for(sessionmaker, offer_id, A, A)
    assert await _claim(sessionmaker, offer_id, A, stars)
    first = await _expires(sessionmaker, offer_id, A)
    assert not await _claim(sessionmaker, offer_id, A, crypto, ago=5)  # another invoice
    assert not await _claim(sessionmaker, offer_id, A, stars, ago=5)  # the same one again
    assert await _expires(sessionmaker, offer_id, A) == first
    assert await purchases(sessionmaker, offer_id) == [(A, "held")]


async def test_an_expired_hold_is_taken_over_by_the_next_claim(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=1)
    stars, crypto = await invoices_for(sessionmaker, offer_id, A, A)
    assert await _claim(sessionmaker, offer_id, A, stars)
    assert await _claim(sessionmaker, offer_id, A, crypto, ago=11)
    assert await purchases(sessionmaker, offer_id) == [(A, "held")]
    assert (await _expires(sessionmaker, offer_id, A))[0] == crypto


async def test_a_sold_copy_is_never_taken_over_or_sold_again(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=3)
    first, again = await invoices_for(sessionmaker, offer_id, A, A)
    assert await _claim(sessionmaker, offer_id, A, first, status="sold", on_sale=False)
    assert not await _claim(sessionmaker, offer_id, A, again)
    assert not await _claim(sessionmaker, offer_id, A, again, status="sold", on_sale=False)
    assert await purchases(sessionmaker, offer_id) == [(A, "sold")]


async def test_only_an_offer_on_sale_is_held_but_a_paid_copy_is_given_anyway(
    sessionmaker: async_sessionmaker,
):
    for number, status in enumerate(("draft", "hidden", "sold_out_manual"), start=10):
        offer_id = await offer(sessionmaker, number=number, status=status)
        paid = await invoice(sessionmaker, A, offer_id)
        assert not await _claim(sessionmaker, offer_id, A, paid)
        assert await _claim(sessionmaker, offer_id, A, paid, status="sold", on_sale=False)


async def test_a_paid_claim_takes_the_buyers_own_hold_but_not_the_last_copy_of_others(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    mine, theirs = await invoices_for(sessionmaker, offer_id, A, B)
    assert await _claim(sessionmaker, offer_id, A, mine)
    assert await _claim(sessionmaker, offer_id, A, mine, status="sold", on_sale=False)
    assert not await _claim(sessionmaker, offer_id, B, theirs, status="sold", on_sale=False)
    assert await purchases(sessionmaker, offer_id) == [(A, "sold")]


async def test_the_job_releases_ended_holds_and_the_invoice_is_forgotten(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=2)
    number = await invoice(sessionmaker, A, offer_id)
    await known(sessionmaker, B)
    assert await hold(sessionmaker, number) is None
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.premium.release_expired(utc_now()) == 0  # still live
        assert await uow.premium.release_expired(utc_now() + timedelta(minutes=11)) == 1
        await uow.commit()
        assert await uow.premium.purchase_of(number) is None
    assert await purchases(sessionmaker, offer_id) == [(A, "expired")]
    assert await _left(sessionmaker, offer_id) == 2


async def test_a_released_buyer_can_hold_again(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=1)
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.premium.release_expired(utc_now() + timedelta(minutes=11))
        await uow.commit()
    assert await hold(sessionmaker, number) is None
    assert await purchases(sessionmaker, offer_id) == [(A, "expired"), (A, "held")]


async def test_a_copy_goes_back_when_its_invoice_is_given_back(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=2)
    held, bought = await invoices_for(sessionmaker, offer_id, A, B)
    assert await hold(sessionmaker, held) is None
    assert await hold(sessionmaker, bought) is None
    assert await pay(sessionmaker, bought) is not None
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.premium.give_back(held) == "released"
        assert await uow.premium.give_back(bought) == "refunded"
        assert await uow.premium.give_back(bought) is None  # nothing left to give back
        await uow.commit()
    assert await purchases(sessionmaker, offer_id) == [(A, "released"), (B, "refunded")]
    assert await _left(sessionmaker, offer_id) == 2


async def test_the_edition_cannot_go_below_zero(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=0)
    number = await invoice(sessionmaker, A, offer_id)
    assert not await _claim(sessionmaker, offer_id, A, number)
    assert await _left(sessionmaker, offer_id) == 0
