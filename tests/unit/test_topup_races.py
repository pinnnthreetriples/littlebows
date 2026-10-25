"""Races between the background job and a user pressing «Проверить оплату», on a real file DB."""

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import respx
from aiogram import Bot
from aiogram.types import SuccessfulPayment
from sqlalchemy import event
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from shop_bot.config import Settings
from shop_bot.db.base import Base
from shop_bot.db.models.shop import TopUp, User
from shop_bot.db.session import _sqlite_pragmas, make_sessionmaker
from shop_bot.payments.credit import credit
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.seed import seed
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.topup import new_topup
from tests.fake_cryptobot import CB_API, CB_TOKEN, invoices, mock_cryptobot
from tests.handlers.harness import TEST_TOKEN, RecordingSession

CONFIG = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)


@pytest.fixture
async def maker(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    # A short busy timeout makes a held write lock fail fast instead of after 5 seconds.
    url = f"sqlite+aiosqlite:///{tmp_path.as_posix()}/t.db"
    engine = create_async_engine(url, connect_args={"timeout": 0.5})
    event.listen(engine.sync_engine, "connect", _sqlite_pragmas)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session, demo=False)
        session.add(User(id=77, balance_cents=5000))
        await session.commit()
    yield maker
    await engine.dispose()


@respx.mock
async def test_expiring_job_does_not_undo_a_fresh_payment(maker: async_sessionmaker) -> None:
    mock_cryptobot()
    async with maker() as session:
        day_ago = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=1)
        old = TopUp(
            user_id=77,
            method="cryptobot",
            amount_cents=1000,
            external_id="cb:1",
            created_at=day_ago,
        )
        session.add(old)
        await session.commit()
        topup_id = old.id

    async def pay(uow: Uow) -> None:
        topup = await uow.topups.get(topup_id)
        assert topup is not None
        await credit(uow, topup)

    async with maker() as job_session:
        job_uow = Uow(job_session)
        load = job_uow.topups.pending_crypto

        async def pending_then_user_pays() -> list[TopUp]:
            rows = await load()
            async with maker() as user_session:
                await pay(Uow(user_session))
            return rows

        job_uow.topups.pending_crypto = pending_then_user_pays  # type: ignore[method-assign]
        await jobs.poll_crypto(job_uow, None, CONFIG)  # type: ignore[arg-type]

    async with maker() as session:
        uow = Uow(session)
        await pay(uow)
        user = await uow.users.get(77)
        topup = await uow.topups.get(topup_id)
    assert topup is not None and topup.status == "paid"
    assert user is not None and user.balance_cents == 6000


@respx.mock
async def test_slow_invoice_does_not_lock_purchases(maker: async_sessionmaker) -> None:
    async def slow(_request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1.5)
        return httpx.Response(
            200, json={"ok": True, "result": {"invoice_id": 5, "bot_invoice_url": "u"}}
        )

    respx.post(f"{CB_API}/createInvoice").mock(side_effect=slow)

    async def topup() -> None:
        async with maker() as session:
            await new_topup(Uow(session), CONFIG, 77, 2000, "cryptobot")

    async def spend() -> bool:
        await asyncio.sleep(0.3)
        async with maker() as session:
            uow = Uow(session)
            done = await uow.users.add_balance(77, -100, kind="purchase")
            await uow.commit()
            return done is not None

    _, spent = await asyncio.gather(topup(), spend())
    assert spent


def _old_and_slow_invoices() -> list[TopUp]:
    day_ago = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=1)
    old = TopUp(user_id=77, method="cryptobot", amount_cents=100, external_id="cb:1")
    old.created_at = day_ago  # the job asks once more, then expires it: a write
    fresh = TopUp(user_id=77, method="cryptobot", amount_cents=100, external_id="cb:2")
    return [old, fresh]  # ...and the provider is slow to answer about the fresh one


def _mock_old_and_slow() -> None:
    async def slow(_request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1.5)
        return httpx.Response(200, json=invoices((2, "active")))

    fake = mock_cryptobot()
    fake.by_id = {1: "active"}
    answer_one = fake.polled.side_effect

    async def poll(request: httpx.Request) -> httpx.Response:
        if json.loads(request.content)["invoice_ids"] == "2":
            return await slow(request)
        return answer_one(request)  # type: ignore[misc]

    fake.polled.mock(side_effect=poll)


async def _job(maker: async_sessionmaker, bot: Bot | None = None) -> None:
    async with maker() as session:
        await jobs.poll_crypto(Uow(session), bot, CONFIG)  # type: ignore[arg-type]


@respx.mock
async def test_job_does_not_lock_purchases_while_polling(maker: async_sessionmaker) -> None:
    async with maker() as session:
        session.add_all(_old_and_slow_invoices())
        await session.commit()
    _mock_old_and_slow()

    async def spend() -> bool:
        await asyncio.sleep(0.3)
        async with maker() as session:
            uow = Uow(session)
            try:
                done = await uow.users.add_balance(77, -100, kind="purchase") is not None
                await uow.commit()
            except OperationalError:
                return False
            return done

    _, spent = await asyncio.gather(_job(maker), spend())
    assert spent, "a purchase hit 'database is locked' while the job waited for the provider"


@respx.mock
async def test_stars_payment_is_credited_while_the_job_polls(maker: async_sessionmaker) -> None:
    stars = TopUp(user_id=77, method="stars", amount_cents=1000, stars=770, external_id="s:1")
    async with maker() as session:
        session.add_all([*_old_and_slow_invoices(), stars])
        await session.commit()
        payload = f"topup-{stars.id}"
    _mock_old_and_slow()
    bot = Bot(TEST_TOKEN, session=RecordingSession())

    async def stars_arrive() -> str:
        await asyncio.sleep(0.3)
        async with maker() as session:
            return await stars_paid(Uow(session), bot, CONFIG, _payment(payload, "ch-1"), 77)

    _, reply = await asyncio.gather(_job(maker, bot), stars_arrive())
    assert "баланс пополнен" in reply
    async with maker() as session:
        user = await Uow(session).users.get(77)
        assert user is not None and user.balance_cents == 6000


def _payment(payload: str, charge_id: str) -> SuccessfulPayment:
    return SuccessfulPayment(
        currency="XTR",
        total_amount=770,
        invoice_payload=payload,
        telegram_payment_charge_id=charge_id,
        provider_payment_charge_id="",
    )
