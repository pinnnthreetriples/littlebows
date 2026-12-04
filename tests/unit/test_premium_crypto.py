"""Buying a premium video with CryptoBot: the hold is taken with the invoice and lasts as long as it."""

from datetime import timedelta

import httpx
import pytest
import respx
from aiogram import Bot
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.checkout import open_invoice
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium_hold import SOLD_OUT
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession
from tests.unit.premium_shop import expire_holds, hold, invoice, known, offer, purchases
from tests.unit.stars_fakes import orders, row

CONFIG = Settings(
    bot_token=TEST_TOKEN,
    admin_ids=frozenset({ADMIN_ID}),
    cryptobot_token=CB_TOKEN,
    cryptobot_api_base=CB_API,
)
BUYER, OTHER = 931, 932


@pytest.fixture
async def bot():
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


async def _open(maker: async_sessionmaker, bot: Bot, user_id: int, offer_id: int) -> int:
    await known(maker, user_id)
    async with maker() as session:
        found = await open_invoice(
            Uow(session), CONFIG, user_id, "premium", offer_id, "cryptobot", bot
        )
        return found.id


@respx.mock
async def test_the_copy_is_held_for_the_whole_life_of_the_invoice(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    FakeCryptoBot()
    offer_id = await offer(sessionmaker, stock=1)
    before = utc_now()
    number = await _open(sessionmaker, bot, BUYER, offer_id)
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "held")]
    made = await row(sessionmaker, number)
    assert made.expires_at is not None
    assert before + timedelta(minutes=14) < made.expires_at < before + timedelta(minutes=16)
    async with sessionmaker() as session:
        copy = await Uow(session).premium.copy_of(offer_id, BUYER)
    assert copy is not None and copy.expires_at == made.expires_at


@respx.mock
async def test_the_last_copy_is_refused_to_a_second_crypto_buyer_before_any_link_is_made(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    fake = FakeCryptoBot()
    offer_id = await offer(sessionmaker, stock=1)
    await _open(sessionmaker, bot, BUYER, offer_id)
    await known(sessionmaker, OTHER)
    async with sessionmaker() as session:
        with pytest.raises(Notice, match=SOLD_OUT[:20]):
            await open_invoice(Uow(session), CONFIG, OTHER, "premium", offer_id, "cryptobot", bot)
    assert fake.created == ["1"]
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "held")]


@respx.mock
async def test_a_provider_that_refuses_a_link_gives_the_copy_back(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    respx.post(f"{CB_API}/createInvoice").mock(return_value=httpx.Response(500))
    offer_id = await offer(sessionmaker, stock=1)
    with pytest.raises(Notice):
        await _open(sessionmaker, bot, BUYER, offer_id)
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "released")]
    assert await _can_hold(sessionmaker, offer_id, OTHER)


async def _can_hold(maker: async_sessionmaker, offer_id: int, user_id: int) -> bool:
    return await hold(maker, await invoice(maker, user_id, offer_id)) is None


@respx.mock
async def test_a_payment_the_poll_finds_gives_the_video_once(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    fake = FakeCryptoBot()
    offer_id = await offer(sessionmaker, stock=1)
    number = await _open(sessionmaker, bot, BUYER, offer_id)
    fake.statuses[str(number)] = "paid"
    for _ in range(2):
        async with sessionmaker() as session:
            await jobs.poll_crypto(Uow(session), bot, CONFIG)
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "sold")]
    (order,) = await orders(sessionmaker, BUYER)
    assert order.source == "premium"
    assert (await row(sessionmaker, number)).status in ("delivering", "delivered")


@respx.mock
async def test_the_tick_frees_a_hold_whose_invoice_ended_unpaid(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    FakeCryptoBot()
    offer_id = await offer(sessionmaker, stock=1)
    await _open(sessionmaker, bot, BUYER, offer_id)
    await expire_holds(sessionmaker)
    await jobs.tick(bot, sessionmaker, CONFIG)
    assert await purchases(sessionmaker, offer_id) == [(BUYER, "expired")]


@respx.mock
async def test_the_hold_minutes_are_the_owners_setting(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    FakeCryptoBot()
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("premium_hold_minutes", "30")
        await uow.commit()
    offer_id = await offer(sessionmaker, stock=1)
    before = utc_now()
    number = await _open(sessionmaker, bot, BUYER, offer_id)
    made = await row(sessionmaker, number)
    assert made.expires_at is not None
    assert before + timedelta(minutes=29) < made.expires_at < before + timedelta(minutes=31)


@respx.mock
async def test_provider_refusals_are_not_strikes_against_the_buyer(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    respx.post(f"{CB_API}/createInvoice").mock(return_value=httpx.Response(500))
    offer_id = await offer(sessionmaker, stock=5)
    for _ in range(4):
        with pytest.raises(Notice):
            await _open(sessionmaker, bot, BUYER, offer_id)
    async with sessionmaker() as session:  # their time has passed since
        await session.execute(
            update(PremiumPurchase).values(expires_at=utc_now() - timedelta(minutes=1))
        )
        await session.commit()
    answer = {"ok": True, "result": {"invoice_id": 9, "bot_invoice_url": "https://x.test/9"}}
    respx.post(f"{CB_API}/createInvoice").mock(return_value=httpx.Response(200, json=answer))
    number = await _open(sessionmaker, bot, BUYER, offer_id)  # not paused
    assert (await row(sessionmaker, number)).status == "pending"
