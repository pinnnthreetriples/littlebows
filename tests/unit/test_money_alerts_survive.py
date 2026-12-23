"""What the admins are told once in the life of a payment is never lost: the connection to Telegram
broke in that second, or the bot stopped between the commit and the message."""

import asyncio
from collections.abc import Iterator

import pytest
from aiogram import Bot
from aiogram.types import RefundedPayment
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.stars_payments import StarsPaymentRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts, fulfil, jobs, stars_paid, stars_refund
from tests.flaky_telegram import Failure, FlakyTelegram, flaky, lost, server, wait
from tests.outbox import MINUTE, left, pass_time, told
from tests.unit.stars_fakes import CONFIG, OWNER, payment, saved
from tests.unit.test_stars_refund_wallet import _make_invoice

LOCKED = OperationalError("COMMIT", {}, Exception("database is locked"))


@pytest.fixture(autouse=True)
def forget(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0, 0.0))
    for seen in (stars_paid._unsaved, stars_paid._alerted, fulfil._told, fulfil._alerted):
        seen.clear()
    yield
    stars_paid._unsaved.clear()
    stars_paid._untold.clear()


def _heard(telegram: FlakyTelegram, part: str) -> int:
    return len([m for m in told(telegram) if part in m.text])


async def _pay(maker: async_sessionmaker, bot: Bot, payer: int | None, charge="ch-1") -> str:
    async with maker() as session:
        paid = payment("junk", charge)
        return await stars_paid.stars_paid(Uow(session), bot, CONFIG, paid, payer)


async def _refund(maker: async_sessionmaker, bot: Bot, payload="inv-1", total=160) -> None:
    refund = RefundedPayment(
        currency="XTR",
        total_amount=total,
        invoice_payload=payload,
        telegram_payment_charge_id="ch-1",
    )
    async with maker() as session:
        await stars_refund.stars_refunded(Uow(session), bot, CONFIG, refund)


async def _ticks(maker: async_sessionmaker, bot: Bot, monkeypatch: pytest.MonkeyPatch) -> None:
    """The job after Telegram came back, more than once."""
    for minutes in (5, 10, 15):
        pass_time(monkeypatch, MINUTE * minutes)
        await jobs.tick(bot, maker, CONFIG)


@pytest.mark.parametrize("failure", [lost, server, wait])
@pytest.mark.parametrize("payer", [OWNER, None])  # refused by the settling; by the saving already
async def test_a_payment_of_no_invoice_is_told_once_telegram_is_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, failure: Failure, payer
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", failure)
    assert await _pay(sessionmaker, bot, payer) == stars_paid.MANUAL_REPLY
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "не сопоставлен") == 1 and _heard(telegram, "ch-1") == 1
    assert await left(sessionmaker) == []


async def test_a_payment_the_job_saved_later_is_told_too(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    received = stars_paid.Received.of(payment("junk", "ch-1"), None)
    stars_paid._unsaved["ch-1"] = received
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await jobs.tick(bot, sessionmaker, CONFIG)
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "не сопоставлен") == 1


async def _stopped(*_args: object) -> bool:
    raise asyncio.CancelledError


async def test_a_stop_between_the_payment_and_its_message_loses_nothing(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    bot, telegram = flaky()
    with monkeypatch.context() as patch, pytest.raises(asyncio.CancelledError):
        patch.setattr(admin_alerts, "send", _stopped)
        await _pay(sessionmaker, bot, OWNER)
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "не сопоставлен") == 1


@pytest.mark.parametrize("payer", [OWNER, None])
async def test_a_payment_that_was_not_written_is_not_told_as_written(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, payer
) -> None:
    """The message leaves with the rolled back event, and comes with the next try's."""
    bot, telegram = flaky()
    if payer:
        async with sessionmaker() as session:
            received = stars_paid.Received.of(payment("junk", "ch-1"), payer)
            await stars_paid.save(Uow(session), received)

    async def locked(_uow: Uow) -> None:
        raise LOCKED

    with monkeypatch.context() as patch:
        patch.setattr(Uow, "commit", locked)
        assert await _pay(sessionmaker, bot, payer) == stars_paid.SOON_REPLY
    assert _heard(telegram, "не сопоставлен") == 0 and await left(sessionmaker) == []
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "не сопоставлен") == 1


async def test_a_payment_the_database_refused_is_told_with_the_jobs_next_try(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(*_args: object) -> None:
        raise LOCKED

    bot, telegram = flaky()
    telegram.fail("Send", lost)
    with monkeypatch.context() as patch:
        patch.setattr(stars_paid, "save", locked)
        assert await _pay(sessionmaker, bot, OWNER) == stars_paid.SOON_REPLY
        for failure in (lost, None, None):
            telegram.failure = failure
            await jobs.tick(bot, sessionmaker, CONFIG)
    assert _heard(telegram, "База не приняла платёж") == 1


async def test_a_refund_of_an_unknown_payment_is_told_once_telegram_is_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    bot, telegram = flaky()
    telegram.fail("Send", lost)
    await _refund(sessionmaker, bot)
    await _refund(sessionmaker, bot)  # Telegram's second delivery adds no second message
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "Telegram вернул") == 1 and _heard(telegram, "нет в базе") == 1


async def test_a_ban_for_spent_stars_is_told_once_telegram_is_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    invoice_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    bot, telegram = flaky()
    async with sessionmaker() as session:
        paid = payment(f"inv-{invoice_id}", "ch-1", 500)
        await stars_paid.stars_paid(Uow(session), bot, CONFIG, paid, OWNER)
        assert await Uow(session).wallet.change(OWNER, -200, "spin") is not None
        await session.commit()
    telegram.fail("Send", lost)
    await _refund(sessionmaker, bot, f"inv-{invoice_id}", 500)
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        assert user is not None and user.banned
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "уже потрачено 200") == 1


@pytest.mark.parametrize("known", [True, False])  # its payment is in the database, or not
async def test_a_stop_between_the_refund_and_its_message_loses_nothing(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, known: bool
) -> None:
    bot, telegram = flaky()
    if known:
        await _pay(sessionmaker, bot, None)
    with monkeypatch.context() as patch, pytest.raises(asyncio.CancelledError):
        patch.setattr(admin_alerts, "send", _stopped)
        await _refund(sessionmaker, bot)
    kept = await saved(sessionmaker, "ch-1")
    assert kept is not None and kept.status == "refunded"
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "Telegram вернул") == 1


async def test_a_refund_the_database_refused_is_told_once_telegram_is_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(*_args: object) -> None:
        raise LOCKED

    bot, telegram = flaky()
    telegram.fail("Send", lost)
    with monkeypatch.context() as patch:
        patch.setattr(stars_refund, "_apply", locked)
        await _refund(sessionmaker, bot)
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "База не приняла возврат") == 1


@pytest.mark.parametrize(("part", "answer"), [("mark_refunded", False), ("by_charge", None)])
async def test_a_refund_that_never_got_applied_is_told_once_telegram_is_back(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, part: str, answer
) -> None:
    """Somebody else is always first: with the status, with the row itself."""

    async def taken(*_args: object) -> object:
        return answer

    bot, telegram = flaky()
    await _pay(sessionmaker, bot, None)
    telegram.fail("Send", lost)
    with monkeypatch.context() as patch:
        patch.setattr(StarsPaymentRepo, part, taken)
        await _refund(sessionmaker, bot)
    telegram.failure = None
    await _ticks(sessionmaker, bot, monkeypatch)
    assert _heard(telegram, "Не удалось применить возврат") == 1
