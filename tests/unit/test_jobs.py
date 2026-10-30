"""The background top-up job: last check before expiry, underpayments, odd provider answers."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp, User
from shop_bot.payments.credit import Credit, credit
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession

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


def _hours_ago(hours: int) -> datetime:
    return datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=hours)


async def _add_topups(maker: async_sessionmaker, *topups: TopUp) -> None:
    async with maker() as session:
        session.add(User(id=USER_ID, balance_cents=0))
        session.add_all(topups)
        await session.commit()


async def _state(maker: async_sessionmaker, topup_id: int) -> tuple[str, int]:
    async with maker() as session:
        uow = Uow(session)
        topup = await uow.topups.get(topup_id)
        user = await uow.users.get(USER_ID)
        assert topup is not None and user is not None
        return topup.status, user.balance_cents


async def _run_job(maker: async_sessionmaker, bot: Bot) -> None:
    async with maker() as session:
        await jobs.poll_crypto(Uow(session), bot, CONFIG)


def _crypto(topup_id: int, invoice: int, cents: int = 1000, hours: int = 0) -> TopUp:
    return TopUp(
        id=topup_id,
        user_id=USER_ID,
        method="cryptobot",
        amount_cents=cents,
        external_id=f"cb:{invoice}",
        created_at=_hours_ago(hours),
    )


@respx.mock
async def test_old_invoice_paid_while_the_bot_was_down_is_credited(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101, hours=5))
    fake = FakeCryptoBot()
    fake.statuses["101"] = "paid"
    await _run_job(sessionmaker, bot)
    assert fake.poll.called
    assert await _state(sessionmaker, 1) == ("paid", 1000)
    assert any("$10" in t for t in _sent_to(bot, USER_ID))


@respx.mock
async def test_old_unpaid_invoice_expires_after_a_last_check(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101, hours=5), _crypto(2, 102, hours=0))
    fake = FakeCryptoBot()  # the provider still calls both invoices active
    await _run_job(sessionmaker, bot)
    assert fake.poll.call_count == 2  # the old one is asked once more before it is closed
    assert await _state(sessionmaker, 1) == ("expired", 0)
    assert await _state(sessionmaker, 2) == ("pending", 0)


@respx.mock
async def test_invoice_the_provider_calls_expired_expires_at_once(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101), _crypto(2, 102))
    fake = FakeCryptoBot()
    fake.statuses["101"] = "expired"
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("expired", 0)  # no grace window: it is authoritative
    assert await _state(sessionmaker, 2) == ("pending", 0)


@respx.mock
async def test_old_invoice_is_kept_while_the_provider_is_down(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101, hours=5))
    fake = FakeCryptoBot()
    fake.broken["101"] = httpx.ConnectError("down")
    await _run_job(sessionmaker, bot)
    assert fake.poll.called  # it was tried: pending is not just "nobody asked"
    assert await _state(sessionmaker, 1) == ("pending", 0)


@respx.mock
async def test_partial_payment_is_reported_to_buyer_and_admins(
    sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    # CryptoBot prices invoices in USD and only calls them paid in full, so the poller never
    # sees a partial sum from it; a provider that did report one must not credit the invoice.
    await _add_topups(sessionmaker, _crypto(1, 101))
    FakeCryptoBot().statuses["101"] = "paid"

    async def reports_nine_dollars(uow: Uow, _client: object, topup: TopUp) -> Credit:
        return await credit(uow, topup, credited_usd=9.0)

    monkeypatch.setattr(jobs, "poll_topup", reports_nine_dollars)
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("underpaid", 0)
    buyer, admins = _sent_to(bot, USER_ID), _sent_to(bot, ADMIN_ID)
    assert any("$10" in t and "$9" in t and "не пополнен" in t for t in buyer), buyer
    assert any("$10" in t and "$9" in t and "cb:101" in t for t in admins), admins


@respx.mock
async def test_one_malformed_provider_answer_does_not_stop_the_job(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101, cents=500), _crypto(2, 102), _crypto(3, 103))
    fake = FakeCryptoBot()
    fake.broken["101"] = httpx.Response(200, json={"ok": True, "result": "not an object"})
    fake.broken["102"] = httpx.Response(200, json={"ok": True, "result": {"items": [1, 2]}})
    fake.statuses["103"] = "paid"
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("pending", 1000)
    assert (await _state(sessionmaker, 2))[0] == "pending"
    assert (await _state(sessionmaker, 3))[0] == "paid"


@respx.mock
async def test_unreadable_provider_answer_counts_as_down_and_is_retried_next_tick(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, 101), _crypto(2, 102))
    fake = FakeCryptoBot()
    fake.broken["101"] = httpx.Response(200, text="<html>502")
    fake.statuses["102"] = "paid"
    await _run_job(sessionmaker, bot)
    assert [(await _state(sessionmaker, n))[0] for n in (1, 2)] == ["pending", "pending"]
    assert fake.poll.call_count == 1  # a provider that is down is not hammered topup by topup
    del fake.broken["101"]
    await _run_job(sessionmaker, bot)
    assert [(await _state(sessionmaker, n))[0] for n in (1, 2)] == ["pending", "paid"]
