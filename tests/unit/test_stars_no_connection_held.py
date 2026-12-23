"""The Stars bot has 15 connections of its own and 10 seconds to answer a payment check: none is
held while Telegram answers, and what was saved before a message stays when the message fails."""

import asyncio
from datetime import datetime, timedelta
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.types import (
    Chat,
    Message,
    PreCheckoutQuery,
    RefundedPayment,
    SuccessfulPayment,
    Update,
    User,
)
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User as Buyer
from shop_bot.main import build_stars_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, stars_paid, stars_pool
from shop_bot.services.checkout import open_invoice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import SETTING, StarsBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN
from tests.slow_telegram import SlowTelegram
from tests.unit.premium_shop import invoice as premium_invoice
from tests.unit.premium_shop import offer, purchases
from tests.unit.stars_fakes import OWNER, archive, invoice, orders, payment, row, saved

FULL, NEXT = "2:full", "3:next"
BUYER = User(id=OWNER, is_bot=False, first_name="Тест", language_code="ru")


@pytest.fixture
def config() -> Settings:
    """New for each test: nobody has read the admins of the table yet."""
    return Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}))


@pytest.fixture
def telegram(engine: AsyncEngine) -> SlowTelegram:
    return SlowTelegram(engine)


def _dispatcher(
    config: Settings,
    maker: async_sessionmaker,
    telegram: SlowTelegram,
    stars: StarsBot | None = None,
) -> Dispatcher:
    return build_stars_dispatcher(config, maker, Bot(TEST_TOKEN, session=telegram), stars)


def _message(**fields: Any) -> Update:
    chat = Chat(id=OWNER, type="private")
    message = Message(message_id=1, date=datetime.now(), chat=chat, from_user=BUYER, **fields)
    return Update(update_id=1, message=message)


def _paid(payload: str, total: int = 160) -> Update:
    return _message(successful_payment=payment(payload, "ch-1", total))


def _check(payload: str) -> Update:
    query = PreCheckoutQuery(
        id="q", from_user=BUYER, currency="XTR", total_amount=160, invoice_payload=payload
    )
    return Update(update_id=1, pre_checkout_query=query)


async def _feed(dp: Dispatcher, telegram: SlowTelegram, update: Update, *expected: str) -> None:
    bot = Bot(FULL, session=telegram)
    await telegram.none_held(dp.feed_update(bot, update), *expected)


async def test_the_payment_check(
    config: Settings, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    await archive(sessionmaker)
    payload = f"inv-{await invoice(sessionmaker)}"
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _check(payload), "AnswerPreCheckoutQuery")
    assert [getattr(call, "ok", None) for call in telegram.calls] == [True]


async def test_the_copy_held_by_a_payment_check_stays_when_the_answer_fails(
    config: Settings, sessionmaker: async_sessionmaker, engine: AsyncEngine
) -> None:
    offer_id = await offer(sessionmaker)
    payload = f"inv-{await premium_invoice(sessionmaker, OWNER, offer_id)}"
    telegram = SlowTelegram(engine, "AnswerPreCheckoutQuery")
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _check(payload), "AnswerPreCheckoutQuery")
    assert await purchases(sessionmaker, offer_id) == [(OWNER, "held")]


async def test_a_blocked_buyer_is_refused(
    config: Settings, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    async with sessionmaker() as session:
        session.add(Buyer(id=OWNER, banned=True))
        await session.commit()
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _check("inv-1"), "AnswerPreCheckoutQuery")
    assert [getattr(call, "ok", None) for call in telegram.calls] == [False]


async def test_the_start_of_the_stars_bot(
    config: Settings, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _message(text="/start"), "SendMessage")


async def test_the_goods_of_a_payment(
    config: Settings, sessionmaker: async_sessionmaker, engine: AsyncEngine
) -> None:
    await archive(sessionmaker)
    number = await invoice(sessionmaker)
    telegram = SlowTelegram(engine, "SendMessage")
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _paid(f"inv-{number}"), "SendMessage")
    done = await row(sessionmaker, number)
    assert (done.status, done.notified_at) == ("delivered", None)  # the job sends it again
    assert len(await orders(sessionmaker, OWNER)) == 1


async def test_a_payment_with_nothing_to_give(
    config: Settings,
    sessionmaker: async_sessionmaker,
    telegram: SlowTelegram,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(fulfil, "_told", set())  # invoice ids repeat between tests
    monkeypatch.setattr(fulfil, "_alerted", set())
    number = await invoice(sessionmaker)  # the archive is empty
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _paid(f"inv-{number}"), "SendMessage")
    told = {getattr(call, "chat_id", None) for call in telegram.calls}
    assert {OWNER, ADMIN_ID} <= told
    assert (await row(sessionmaker, number)).status == "paid"


async def test_a_payment_of_no_invoice(
    config: Settings, sessionmaker: async_sessionmaker, engine: AsyncEngine
) -> None:
    telegram = SlowTelegram(engine, "SendMessage")
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _paid("junk"), "SendMessage")
    kept = await saved(sessionmaker, "ch-1")
    assert kept is not None and kept.status == "manual"


async def test_a_payment_the_database_did_not_take_reaches_the_admins(
    config: Settings,
    sessionmaker: async_sessionmaker,
    telegram: SlowTelegram,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The alert is the only trace of the payment: the commit before it failing too stops nothing."""

    async def broken(*_args: object) -> None:
        raise OperationalError("COMMIT", {}, Exception("disk I/O error"))

    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0,))
    monkeypatch.setattr(stars_paid, "_unsaved", {})
    monkeypatch.setattr(Uow, "commit", broken)
    bot = Bot(TEST_TOKEN, session=telegram)
    async with sessionmaker() as session:
        paid: SuccessfulPayment = payment("inv-1", "ch-1")
        reply = await telegram.none_held(
            stars_paid.stars_paid(Uow(session), bot, config, paid, OWNER), "SendMessage"
        )
    assert reply == stars_paid.SOON_REPLY


async def test_a_refund(
    config: Settings, sessionmaker: async_sessionmaker, engine: AsyncEngine
) -> None:
    refund = RefundedPayment(
        currency="XTR",
        total_amount=160,
        invoice_payload="inv-1",
        telegram_payment_charge_id="ch-1",
    )
    telegram = SlowTelegram(engine, "SendMessage")
    dp = _dispatcher(config, sessionmaker, telegram)
    await _feed(dp, telegram, _message(refunded_payment=refund), "SendMessage")
    kept = await saved(sessionmaker, "ch-1")
    assert kept is not None and kept.status == "refunded"


async def test_the_link_to_pay_with_stars(
    config: Settings, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    async with sessionmaker() as session:
        session.add(Buyer(id=OWNER))
        await session.commit()
        opened = open_invoice(
            Uow(session), config, OWNER, "game_tries", 5, "stars", Bot(FULL, session=telegram)
        )
        assert (await telegram.none_held(opened, "CreateInvoiceLink")).pay_url


async def _full(maker: async_sessionmaker, pool: list[stars_pool.Spare]) -> None:
    """The next payment fills the current bot."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(stars_pool.LIMIT, "1")
        await uow.settings.set(stars_pool.POOL, stars_pool.dump(pool))
        await uow.settings.set(stars_pool.SINCE, (utc_now() - timedelta(hours=1)).isoformat())
        await uow.commit()


async def test_the_next_bot_of_the_pool(
    config: Settings, sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    await archive(sessionmaker)
    await _full(sessionmaker, [stars_pool.Spare(NEXT, "next")])
    number = await invoice(sessionmaker)

    def make(token: str) -> Bot:
        return Bot(token, session=telegram)

    dp = _dispatcher(config, sessionmaker, telegram, StarsBot(make=make, bot=make(FULL)))
    await _feed(dp, telegram, _paid(f"inv-{number}"), "GetMe", "GetWebhookInfo", "SendMessage")
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(SETTING) == NEXT


async def test_a_payment_that_waits_for_the_change_of_the_bot(
    config: Settings,
    sessionmaker: async_sessionmaker,
    telegram: SlowTelegram,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The change asks Telegram about the next bot with every other payment behind it."""
    held: list[int] = []
    waiting, go = asyncio.Event(), asyncio.Event()

    class Busy(asyncio.Lock):
        async def acquire(self) -> bool:
            held.append(telegram.pool.checkedout())
            waiting.set()
            await go.wait()
            return await super().acquire()

    monkeypatch.setattr(stars_pool, "_lock", Busy())
    stars = StarsBot(bot=Bot(FULL, session=telegram))
    dp = _dispatcher(config, sessionmaker, telegram, stars)
    fed = asyncio.create_task(_feed(dp, telegram, _paid("junk"), "SendMessage"))
    async with asyncio.timeout(10):
        await waiting.wait()
        go.set()
        await fed
    assert held == [0]
