"""Delivery of a paid invoice: exactly once, rolled back as a whole, the message sent again."""

import asyncio
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError, TelegramNetworkError
from aiogram.methods import SendMessage, TelegramMethod
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import CONFIG, OWNER, archive, invoice, orders, recording_bot, row, sent


@pytest.fixture(autouse=True)
def forget() -> None:
    fulfil._told.clear()
    fulfil._alerted.clear()


async def _deliver(maker: async_sessionmaker, invoice_id: int) -> object:
    async with maker() as session:
        try:
            return await fulfil.deliver(Uow(session), invoice_id)
        except Notice as notice:
            return notice


async def test_two_deliveries_at_once_give_the_goods_once(filedb: async_sessionmaker) -> None:
    await archive(filedb)
    invoice_id = await invoice(filedb, status="paid")
    results = await asyncio.gather(*(_deliver(filedb, invoice_id) for _ in range(4)))
    assert sum(result is not None for result in results) == 1
    assert len(await orders(filedb, OWNER)) == 1
    assert (await row(filedb, invoice_id)).status == "delivered"


async def test_a_failed_delivery_leaves_the_invoice_paid_and_nothing_given(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker, ["https://mega.nz/file/only"])  # two are asked for
    invoice_id = await invoice(sessionmaker, status="paid")
    assert isinstance(await _deliver(sessionmaker, invoice_id), Notice)
    done = await row(sessionmaker, invoice_id)
    assert (done.status, done.order_id, done.delivered_at) == ("paid", None, None)
    assert await orders(sessionmaker, OWNER) == []


async def test_an_unpaid_or_closed_invoice_delivers_nothing(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    for status in ("pending", "expired", "cancelled", "refunded", "failed"):
        invoice_id = await invoice(sessionmaker, status=status)
        assert await _deliver(sessionmaker, invoice_id) is None
    assert await orders(sessionmaker, OWNER) == []


async def test_a_lost_message_is_sent_again_and_only_once(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker, status="paid")
    bot = recording_bot()
    assert isinstance(bot.session, RecordingSession)
    real = bot.session.make_request
    down = {"on": True}

    async def flaky(bot_: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        if isinstance(method, SendMessage) and down["on"]:
            raise TelegramNetworkError(method=method, message="down")
        return await real(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", flaky)
    async with sessionmaker() as session:
        assert await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)
    assert (await row(sessionmaker, invoice_id)).notified_at is None  # delivered, not announced
    assert len(await orders(sessionmaker, OWNER)) == 1
    down["on"] = False
    for _ in range(2):
        async with sessionmaker() as session:
            await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert len(sent(bot, OWNER)) == 1 and (await row(sessionmaker, invoice_id)).notified_at
    assert len(await orders(sessionmaker, OWNER)) == 1


async def test_a_buyer_who_blocked_the_bot_is_not_retried_forever(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker, status="paid")
    bot = recording_bot()
    assert isinstance(bot.session, RecordingSession)
    real = bot.session.make_request

    async def blocked(bot_: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        if isinstance(method, SendMessage):
            raise TelegramForbiddenError(method=method, message="blocked")
        return await real(bot_, method, timeout)

    monkeypatch.setattr(bot.session, "make_request", blocked)
    async with sessionmaker() as session:
        assert await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)
    assert (await row(sessionmaker, invoice_id)).notified_at is not None


async def test_an_old_unannounced_delivery_is_left_alone(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker, status="paid")
    async with sessionmaker() as session:
        await fulfil.deliver(Uow(session), invoice_id)
    async with sessionmaker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(invoice_id)
        assert found is not None
        found.delivered_at = utc_now() - fulfil.ANNOUNCE_WINDOW - timedelta(minutes=1)
        await uow.commit()
    bot = recording_bot()
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert sent(bot, OWNER) == []


async def test_one_run_of_the_job_gives_every_paid_invoice_and_tells_every_buyer(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    ids = [await invoice(sessionmaker, status="paid", count=1) for _ in range(3)]
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), recording_bot(), CONFIG)
    rows = [await row(sessionmaker, n) for n in ids]
    assert [r.status for r in rows] == ["delivered"] * 3
    assert all(r.notified_at is not None for r in rows)
