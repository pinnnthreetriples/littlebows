"""The background CryptoBot job: payments found, last check before expiry, odd provider answers."""

from collections.abc import AsyncIterator

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, jobs
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession
from tests.unit.stars_fakes import LINKS, archive, invoice, orders, row

CONFIG = Settings(
    bot_token=TEST_TOKEN,
    admin_ids=frozenset({ADMIN_ID}),
    cryptobot_token=CB_TOKEN,
    cryptobot_api_base=CB_API,
)


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


def _sent_to(bot: Bot, chat_id: int) -> list[str]:
    assert isinstance(bot.session, RecordingSession)
    calls = bot.session.calls
    return [
        c.text or "" for c in calls if type(c).__name__ == "SendMessage" and c.chat_id == chat_id
    ]


async def _crypto(maker: async_sessionmaker, hours_ago: int = 0) -> int:
    return await invoice(maker, USER_ID, method="cryptobot", count=1, hours_ago=hours_ago)


async def _status(maker: async_sessionmaker, invoice_id: int) -> str:
    return (await row(maker, invoice_id)).status


async def _run_job(maker: async_sessionmaker, bot: Bot) -> None:
    async with maker() as session:
        await jobs.poll_crypto(Uow(session), bot, CONFIG)


@respx.mock
async def test_an_invoice_paid_while_the_bot_was_down_is_delivered(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await archive(sessionmaker)
    invoice_id = await _crypto(sessionmaker, hours_ago=5)
    fake = FakeCryptoBot()
    fake.statuses[str(invoice_id)] = "paid"
    await _run_job(sessionmaker, bot)
    assert fake.poll.called
    assert await _status(sessionmaker, invoice_id) == "delivered"
    [order] = await orders(sessionmaker, USER_ID)
    assert order.content == LINKS[0]
    assert any(LINKS[0] in text for text in _sent_to(bot, USER_ID))
    await _run_job(sessionmaker, bot)  # the delivered invoice is not polled or given again
    assert len(await orders(sessionmaker, USER_ID)) == 1


@respx.mock
async def test_an_old_unpaid_invoice_expires_after_a_last_check(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    old, fresh = await _crypto(sessionmaker, hours_ago=5), await _crypto(sessionmaker)
    fake = FakeCryptoBot()  # the provider still calls both invoices active
    await _run_job(sessionmaker, bot)
    assert fake.poll.call_count == 2  # the old one is asked once more before it is closed
    assert await _status(sessionmaker, old) == "expired"
    assert await _status(sessionmaker, fresh) == "pending"


@respx.mock
async def test_an_invoice_the_provider_calls_expired_expires_at_once(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    first, second = await _crypto(sessionmaker), await _crypto(sessionmaker)
    fake = FakeCryptoBot()
    fake.statuses[str(first)] = "expired"
    await _run_job(sessionmaker, bot)
    assert await _status(sessionmaker, first) == "expired"  # no grace: it is authoritative
    assert await _status(sessionmaker, second) == "pending"


@respx.mock
async def test_an_old_invoice_is_kept_while_the_provider_is_down(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    invoice_id = await _crypto(sessionmaker, hours_ago=5)
    fake = FakeCryptoBot()
    fake.broken[str(invoice_id)] = httpx.ConnectError("down")
    await _run_job(sessionmaker, bot)
    assert fake.poll.called  # it was tried: pending is not just "nobody asked"
    assert await _status(sessionmaker, invoice_id) == "pending"


@respx.mock
async def test_one_malformed_provider_answer_does_not_stop_the_job(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await archive(sessionmaker)
    first, second, third = [await _crypto(sessionmaker) for _ in range(3)]
    fake = FakeCryptoBot()
    fake.broken[str(first)] = httpx.Response(200, json={"ok": True, "result": "not an object"})
    fake.broken[str(second)] = httpx.Response(200, json={"ok": True, "result": {"items": [1, 2]}})
    fake.statuses[str(third)] = "paid"
    await _run_job(sessionmaker, bot)
    assert [await _status(sessionmaker, n) for n in (first, second, third)] == [
        "pending",
        "pending",
        "delivered",
    ]


@respx.mock
async def test_an_unreadable_answer_counts_as_down_and_is_retried_next_tick(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await archive(sessionmaker)
    first, second = await _crypto(sessionmaker), await _crypto(sessionmaker)
    fake = FakeCryptoBot()
    fake.broken[str(first)] = httpx.Response(200, text="<html>502")
    fake.statuses[str(second)] = "paid"
    await _run_job(sessionmaker, bot)
    assert [await _status(sessionmaker, n) for n in (first, second)] == ["pending", "pending"]
    assert fake.poll.call_count == 1  # a provider that is down is not hammered invoice by invoice
    del fake.broken[str(first)]
    await _run_job(sessionmaker, bot)
    assert [await _status(sessionmaker, n) for n in (first, second)] == ["pending", "delivered"]


@respx.mock
async def test_a_paid_invoice_without_videos_waits_and_is_delivered_by_the_next_tick(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    fulfil._told.clear()
    fulfil._alerted.clear()
    invoice_id = await _crypto(sessionmaker)
    FakeCryptoBot().statuses[str(invoice_id)] = "paid"
    await _run_job(sessionmaker, bot)
    assert await _status(sessionmaker, invoice_id) == "paid"  # the money is in, nothing to give
    assert len(_sent_to(bot, ADMIN_ID)) == 1
    await archive(sessionmaker)
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert await _status(sessionmaker, invoice_id) == "delivered"
    assert len(await orders(sessionmaker, USER_ID)) == 1
