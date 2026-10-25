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
from shop_bot.payments.credit import Credit
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from tests.fake_cryptobot import CB_API, CB_TOKEN, mock_cryptobot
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


def _crypto(topup_id: int, cents: int = 1000, hours: int = 0) -> TopUp:
    return TopUp(
        id=topup_id,
        user_id=USER_ID,
        method="cryptobot",
        amount_cents=cents,
        external_id=f"cb:{topup_id}",
        created_at=_hours_ago(hours),
    )


@respx.mock
async def test_old_invoice_paid_while_the_bot_was_down_is_credited(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, hours=5))
    fake = mock_cryptobot()
    fake.status = "paid"
    await _run_job(sessionmaker, bot)
    assert fake.polled.called
    assert await _state(sessionmaker, 1) == ("paid", 1000)


@respx.mock
async def test_old_unpaid_invoice_expires_after_a_last_check(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, hours=5), _crypto(2, hours=0))
    mock_cryptobot()
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("expired", 0)
    assert await _state(sessionmaker, 2) == ("pending", 0)


@respx.mock
async def test_old_invoice_is_kept_while_the_provider_is_down(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, hours=5))
    mock_cryptobot().polled.mock(side_effect=httpx.ConnectError("down"))
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("pending", 0)


async def test_underpaid_invoice_is_reported_to_buyer_and_admins(
    sessionmaker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    # CryptoBot prices in USD and never reports less than the invoice; the report still works.
    async def short(_uow: Uow, _client: object, _topup: TopUp) -> Credit:
        return Credit("underpaid", received=900)

    monkeypatch.setattr(jobs, "poll_topup", short)
    await _add_topups(sessionmaker, _crypto(1))
    await _run_job(sessionmaker, bot)
    buyer, admins = _sent_to(bot, USER_ID), _sent_to(bot, ADMIN_ID)
    assert any("$10" in t and "$9" in t and "не пополнен" in t for t in buyer), buyer
    assert any("$10" in t and "$9" in t and "cb:1" in t for t in admins), admins


@respx.mock
async def test_one_malformed_provider_answer_does_not_stop_the_job(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await _add_topups(sessionmaker, _crypto(1, cents=500), _crypto(2), _crypto(3))
    odd = httpx.Response(200, json={"ok": True, "result": {"items": ["not an object"]}})
    fake = mock_cryptobot()
    fake.by_id = {1: odd, 2: odd, 3: "paid"}
    await _run_job(sessionmaker, bot)
    assert await _state(sessionmaker, 1) == ("pending", 1000)
    assert (await _state(sessionmaker, 2))[0] == "pending"
    assert (await _state(sessionmaker, 3))[0] == "paid"
