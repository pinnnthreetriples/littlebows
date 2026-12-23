"""What a play sends to the chat (its videos, the newbie's offer, a won discount, a
refused withdrawal): no connection is
held while Telegram answers, and a message that fails takes back nothing."""

import pytest
from aiogram import Bot
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount_offer import send_discount
from shop_bot.services.games.award import SOURCE
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.games.pay_out import notify_refunded
from shop_bot.services.lifetime import utc_now
from shop_bot.services.newbie_offer import send_offer
from shop_bot.services.personal_discount import SCENARIO, grant
from tests.handlers.harness import TEST_TOKEN
from tests.slow_telegram import SlowTelegram
from tests.unit.stars_fakes import CONFIG
from tests.unit.starter_external_fakes import external, purchased
from tests.unit.starter_fakes import setup
from tests.unit.test_game_discount_offer import _won
from tests.unit.test_game_discount_offer import own_lock as own_lock  # the play's lock, per test
from tests.unit.test_games_play import USER

LINK = "https://mega.nz/file/v{}#key"


@pytest.fixture(params=[(), ("SendRichMessage", "SendMessage")], ids=["slow", "slow, then down"])
def telegram(request: pytest.FixtureRequest, engine: AsyncEngine) -> SlowTelegram:
    return SlowTelegram(engine, *request.param)


async def _order(maker: async_sessionmaker, links: int) -> int:
    async with maker() as session:
        session.add(User(id=USER, first_name="Аня"))
        order = Order(
            user_id=USER,
            product_name="Видео",
            price_cents=0,
            total_cents=0,
            status="delivered",
            source=SOURCE,
            content="\n".join(LINK.format(n) for n in range(links)),
        )
        session.add(order)
        await session.commit()
        return order.id


@pytest.mark.parametrize(
    ("links", "sent"), [(2, "SendMessage"), (400, "SendDocument")], ids=["message", "file"]
)
async def test_the_videos(
    sessionmaker: async_sessionmaker, telegram: SlowTelegram, links: int, sent: str
) -> None:
    order_id = await _order(sessionmaker, links)
    bot = Bot(TEST_TOKEN, session=telegram)
    await telegram.none_held(send_prize(bot, sessionmaker, order_id), sent, "SendMessage")
    async with sessionmaker() as session:
        order = await session.get(Order, order_id)
        assert order is not None and order.status == "delivered"


async def test_a_queued_link(sessionmaker: async_sessionmaker, engine: AsyncEngine) -> None:
    await setup(sessionmaker, count=1)
    await purchased(sessionmaker, 1)
    _, order_id, _ = await external(sessionmaker, "gift")
    async with sessionmaker() as session:
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.order_id < order_id).values(status="sent")
        )
        await session.execute(update(VideoDelivery).values(next_attempt_at=utc_now()))
        await session.commit()
    telegram = SlowTelegram(engine)
    bot = Bot(TEST_TOKEN, session=telegram)
    await telegram.none_held(send_prize(bot, sessionmaker, order_id), "SendMessage")
    async with sessionmaker() as session:
        found = select(VideoDelivery).where(VideoDelivery.order_id == order_id)
        delivery = await session.scalar(found)
        assert delivery is not None and delivery.slot_message_id is not None


async def test_the_newbies_offer(sessionmaker: async_sessionmaker, telegram: SlowTelegram) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=USER, first_name="Аня"))
        await uow.commit()
        assert await grant(uow, USER, utc_now(), SCENARIO)
        await uow.commit()
    bot = Bot(TEST_TOKEN, session=telegram)
    await telegram.none_held(send_offer(bot, sessionmaker, USER, CONFIG.tz), "SendRichMessage")
    async with sessionmaker() as session:
        assert await Uow(session).discounts.of(USER) is not None


async def test_a_won_discount(sessionmaker: async_sessionmaker, telegram: SlowTelegram) -> None:
    async with sessionmaker() as session:
        play_id = await _won(Uow(session))
    bot = Bot(TEST_TOKEN, session=telegram)
    job = send_discount(bot, sessionmaker, USER, play_id, CONFIG.tz)
    await telegram.none_held(job, "SendRichMessage")
    async with sessionmaker() as session:
        assert await Uow(session).discounts.won_of_play(play_id) is not None


async def test_a_refused_withdrawal(
    sessionmaker: async_sessionmaker, telegram: SlowTelegram
) -> None:
    async with sessionmaker() as session:
        session.add(User(id=USER, first_name="Аня"))
        await session.flush()
        payout = Payout(user_id=USER, amount=100, status="rejected", request_id="back-req-01")
        session.add(payout)
        await session.commit()
    bot = Bot(TEST_TOKEN, session=telegram)
    async with sessionmaker() as session:
        await telegram.none_held(notify_refunded(Uow(session), bot, payout.id), "SendMessage")
    async with sessionmaker() as session:
        saved = await session.get(Payout, payout.id)
        assert saved is not None and (saved.notified_at is None) == bool(telegram.down)
