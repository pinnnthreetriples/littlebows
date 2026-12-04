"""The edges of a premium purchase: a payment with no copy left, paying twice, a hold that ended,
a restart, a buyer who blocked the bot, a refund before the video was given."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError
from aiogram.methods import TelegramMethod
from aiogram.types import RefundedPayment
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order, StarsPayment
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.errors import Notice
from shop_bot.services.jobs import tick
from shop_bot.services.premium import check
from shop_bot.services.premium_hold import release_expired
from shop_bot.services.stars_refund import stars_refunded
from tests.handlers.harness import RecordingSession
from tests.unit.premium_shop import expire_holds, hold, invoice, known, offer, pay, purchases
from tests.unit.stars_fakes import CONFIG, orders, recording_bot, row

A, B = 911, 912
DISCORD_ID = 2**54 + 5


async def _rows(maker: async_sessionmaker, model) -> int:
    async with maker() as session:
        return int(await session.scalar(select(func.count()).select_from(model)) or 0)


async def _screen_text(maker: async_sessionmaker, invoice_id: int) -> str:
    async with maker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(invoice_id)
        assert found is not None
        return (await fulfil.KINDS[found.kind].screen(uow, recording_bot(), found, False)).text


async def test_a_payment_after_the_hold_ended_takes_a_free_copy(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=2)
    number = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    assert await hold(sessionmaker, number) is None
    await expire_holds(sessionmaker)
    async with sessionmaker() as session:
        await release_expired(Uow(session))
    assert await purchases(sessionmaker, offer_id) == [(A, "released")]
    assert await pay(sessionmaker, number) is not None  # CryptoBot paid inside its grace
    assert await purchases(sessionmaker, offer_id) == [(A, "released"), (A, "sold")]
    assert len(await orders(sessionmaker, A)) == 1


async def test_a_payment_with_no_copy_left_is_owed_back_and_the_buyer_goes_to_support(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    late = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    other = await invoice(sessionmaker, B, offer_id)
    assert await hold(sessionmaker, late) is None
    await expire_holds(sessionmaker)  # A's hold ended; B takes the copy and pays
    assert await hold(sessionmaker, other) is None
    assert await pay(sessionmaker, other) is not None
    given = await pay(sessionmaker, late)
    assert given is not None and given.order_id is None  # handled, nothing given, no retries
    assert (await row(sessionmaker, late)).status == "delivered"
    assert sorted(await purchases(sessionmaker, offer_id)) == [(A, "refund_due"), (B, "sold")]
    assert await orders(sessionmaker, A) == []
    assert await _rows(sessionmaker, VideoDelivery) == 1  # B's only
    assert "Копии закончились" in await _screen_text(sessionmaker, late)


async def test_paying_twice_gives_one_copy_and_owes_the_second_payment(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=5)
    stars = await invoice(sessionmaker, A, offer_id)
    crypto = await invoice(sessionmaker, A, offer_id, method="cryptobot", minutes=15)
    assert await hold(sessionmaker, stars) is None
    assert await pay(sessionmaker, stars) is not None
    assert await pay(sessionmaker, crypto) is not None
    assert sorted(await purchases(sessionmaker, offer_id)) == [(A, "refund_due"), (A, "sold")]
    assert len(await orders(sessionmaker, A)) == 1
    assert await _rows(sessionmaker, VideoIssue) == 1


async def test_the_second_delivery_of_one_invoice_changes_nothing(sessionmaker: async_sessionmaker):
    offer_id = await offer(sessionmaker, stock=2)
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    first = await pay(sessionmaker, number)
    assert first is not None
    async with sessionmaker() as session:
        assert await fulfil.deliver(Uow(session), number) is None
    assert len(await orders(sessionmaker, A)) == 1
    assert await purchases(sessionmaker, offer_id) == [(A, "sold")]


async def test_a_restart_keeps_a_live_hold_and_the_job_frees_only_the_ended_ones(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=2)
    live, ended = await invoice(sessionmaker, A, offer_id), await invoice(sessionmaker, B, offer_id)
    assert await hold(sessionmaker, live) is None
    assert await hold(sessionmaker, ended) is None
    async with sessionmaker() as session:  # B's hold ends while the bot is down
        copy = await Uow(session).premium.copy_of(offer_id, B)
        assert copy is not None
        copy.expires_at = copy.created_at.replace(year=2000)
        await session.commit()
    await tick(recording_bot(), sessionmaker, CONFIG)  # the first tick after the restart
    assert await purchases(sessionmaker, offer_id) == [(A, "held"), (B, "released")]
    assert await pay(sessionmaker, live) is not None
    assert await purchases(sessionmaker, offer_id) == [(A, "sold"), (B, "released")]


async def test_a_buyer_who_owns_the_video_or_uses_discord_or_finds_it_gone_is_told_so(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    await known(sessionmaker, A, B)
    async with sessionmaker() as session:
        uow = Uow(session)
        found = await uow.premium.get(offer_id)
        assert found is not None
        link = await uow.videos.get(found.link_id)
        assert link is not None
        await uow.videos.issue(B, None, [link])  # the file came from the ordinary archive
        await uow.commit()
    async with sessionmaker() as session:
        await check(Uow(session), A, offer_id)  # a stranger may buy
        for user_id in (B, DISCORD_ID):
            with pytest.raises(Notice):
                await check(Uow(session), user_id, offer_id)
        with pytest.raises(Notice):
            await check(Uow(session), A, offer_id + 99)


async def test_a_buyer_who_blocked_the_bot_keeps_the_copy_and_the_delivery_stays_queued(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
):
    offer_id = await offer(sessionmaker, stock=1)
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    await pay(sessionmaker, number)
    bot: Bot = recording_bot()
    assert isinstance(bot.session, RecordingSession)

    async def blocked(bot_: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        raise TelegramForbiddenError(method=method, message="blocked")

    monkeypatch.setattr(bot.session, "make_request", blocked)
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert await purchases(sessionmaker, offer_id) == [(A, "sold")]
    async with sessionmaker() as session:
        (queued,) = (await session.scalars(select(VideoDelivery))).all()
    assert queued.status != "sent"
    assert await _rows(sessionmaker, Order) == 1


async def _refund(maker: async_sessionmaker, number: int) -> None:
    payload = f"inv-{number}"
    async with maker() as session:
        session.add(
            StarsPayment(
                charge_id="ch-1",
                payer_id=A,
                payload=payload,
                currency="XTR",
                total_amount=160,
                status="credited",
                invoice_id=number,
            )
        )
        await session.commit()
    refund = RefundedPayment(
        currency="XTR",
        total_amount=160,
        invoice_payload=payload,
        telegram_payment_charge_id="ch-1",
    )
    async with maker() as session:
        await stars_refunded(Uow(session), recording_bot(), CONFIG, refund)


async def test_stars_taken_back_before_the_video_was_given_return_the_copy(
    sessionmaker: async_sessionmaker,
):
    offer_id = await offer(sessionmaker, stock=1)
    number = await invoice(sessionmaker, A, offer_id)
    assert await hold(sessionmaker, number) is None
    async with sessionmaker() as session:  # paid, the video is queued but not sent yet
        uow = Uow(session)
        assert await fulfil.mark_paid(uow, number)
        await uow.commit()
        assert await fulfil.deliver(uow, number) is not None
    await _refund(sessionmaker, number)
    assert (await row(sessionmaker, number)).status == "refunded"
    assert await purchases(sessionmaker, offer_id) == [(A, "refunded")]
    other = await invoice(sessionmaker, B, offer_id)
    assert await hold(sessionmaker, other) is None  # the copy is on sale again
