"""The background CryptoBot job: payments found, last check before expiry, odd provider answers."""

from collections.abc import AsyncIterator
from dataclasses import replace

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, jobs
from shop_bot.services.purchases import KINDS
from shop_bot.services.render import Rendered
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession
from tests.unit.stars_fakes import LINKS, OWNER, archive, invoice, orders, row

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
    assert order.content in LINKS
    assert any(order.content in text for text in _sent_to(bot, USER_ID))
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


EMPTY = httpx.Response(200, json={"ok": True, "result": {"items": []}})  # "no such invoice"


@pytest.fixture(autouse=True)
def forget_alerts() -> None:
    jobs._unknown_alerted.clear()


@respx.mock
async def test_a_pending_invoice_the_provider_does_not_know_is_not_expired_but_reported_once(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    invoice_id = await _crypto(sessionmaker, hours_ago=5)
    FakeCryptoBot().broken[str(invoice_id)] = EMPTY
    await _run_job(sessionmaker, bot)
    assert (
        await _status(sessionmaker, invoice_id) == "pending"
    )  # an empty answer may hide a payment
    [alert] = _sent_to(bot, ADMIN_ID)
    assert f"№{invoice_id}" in alert and "не знает" in alert
    await _run_job(sessionmaker, bot)
    assert len(_sent_to(bot, ADMIN_ID)) == 1  # told once, not every 30 seconds


@respx.mock
async def test_a_cancelled_invoice_the_provider_does_not_know_expires_quietly(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    invoice_id = await invoice(
        sessionmaker, USER_ID, status="cancelled", method="cryptobot", count=1, hours_ago=5
    )
    FakeCryptoBot().broken[str(invoice_id)] = EMPTY  # deleted at the provider: expected
    await _run_job(sessionmaker, bot)
    assert await _status(sessionmaker, invoice_id) == "expired"
    assert _sent_to(bot, ADMIN_ID) == []


@respx.mock
async def test_an_unknown_invoice_is_not_news_before_its_last_chance(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    invoice_id = await _crypto(sessionmaker)
    FakeCryptoBot().broken[str(invoice_id)] = EMPTY
    await _run_job(sessionmaker, bot)
    assert await _status(sessionmaker, invoice_id) == "pending"
    assert _sent_to(bot, ADMIN_ID) == []


@respx.mock
async def test_an_unknown_invoice_found_paid_later_is_still_delivered(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await archive(sessionmaker)
    invoice_id = await _crypto(sessionmaker, hours_ago=5)
    fake = FakeCryptoBot()
    fake.broken[str(invoice_id)] = EMPTY
    await _run_job(sessionmaker, bot)  # an empty answer: the invoice is kept ...
    del fake.broken[str(invoice_id)]
    fake.statuses[str(invoice_id)] = "paid"
    await _run_job(sessionmaker, bot)  # ... so the payment that was behind it is found
    assert await _status(sessionmaker, invoice_id) == "delivered"


async def test_a_goods_screen_that_cannot_be_built_does_not_stop_the_other_announcements(
    sessionmaker: async_sessionmaker,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    await archive(sessionmaker)
    broken_id = await invoice(sessionmaker, OWNER, status="paid", count=1)
    fine_id = await invoice(sessionmaker, OWNER + 1, status="paid", count=1)
    real = KINDS["video"]

    async def screen(uow: Uow, bot_: Bot, found: Invoice, edit: bool) -> Rendered:
        if found.id == broken_id:
            raise RuntimeError("the screen is broken")
        return await real.screen(uow, bot_, found, edit)

    monkeypatch.setitem(KINDS, "video", replace(real, screen=screen))
    reached = {"notices": False}

    async def notices(*_args: object) -> None:
        reached["notices"] = True

    monkeypatch.setattr(jobs, "run_notices", notices)
    await jobs.tick(bot, sessionmaker, CONFIG)  # must not raise: the job goes on to the rest
    assert reached["notices"], "the tick was aborted before the notices"
    assert (await row(sessionmaker, fine_id)).notified_at is not None
    assert _sent_to(bot, OWNER + 1)
    broken = await row(sessionmaker, broken_id)
    assert broken.status == "delivered" and broken.notified_at is None  # tried again next tick
    assert any(r.exc_info for r in caplog.records if "could not be built" in r.getMessage())
