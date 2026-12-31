"""A bought order of more than three videos is not sent to the chat: it waits in «Мой архив»."""

import pytest
import respx
from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services.videos import order_screen
from tests.handlers.archive_helpers import counts, media_calls
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter
from tests.video_stock import stock

POSTS = [f"https://t.me/c/1234567890/{n}" for n in range(1, 9)]
CRYPTO = "💲 Оплатить CryptoBot"
IN_ARCHIVE = "Они в твоём архиве"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _buy(client: Chatter, maker: async_sessionmaker, count: int, links: list[str]) -> str:
    """Pays for `count` videos; the callback of «Проверить оплату», to press it once more."""
    fake = FakeCryptoBot()
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, links)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        await uow.commit()
    await client.say("/start")
    await client.open_videos()
    await client.press("✍️ Своё количество")
    await client.say(str(count))
    await client.press(CRYPTO)
    fake.statuses["1"] = "paid"
    check = client.callback_for("🔄 Проверить оплату")
    await client.press_data(check)
    return check


@respx.mock
async def test_four_videos_wait_in_the_archive_and_open_one_by_one(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    check = await _buy(client, sessionmaker, 4, POSTS)
    assert "Заказ №1. Твои видео: 4" in client.text() and IN_ARCHIVE in client.text()
    assert "📂 Мой архив" in client.buttons() and "🎬 Ещё 2 видео — 160⭐" in client.buttons()
    assert not media_calls(client)  # nothing was sent to the chat
    assert await counts(sessionmaker) == (1, 4, 0)  # an order, 4 issued videos, no delivery queue
    async with sessionmaker() as session:
        order = await session.get(Order, 1)
        assert order is not None and order.status == "delivered"
        issue = await session.scalar(select(VideoIssue.id).order_by(VideoIssue.id))
    await client.press_data(check)  # the screen shown again sends nothing either
    assert not media_calls(client) and await counts(sessionmaker) == (1, 4, 0)
    await client.tap("📂 Мой архив")
    assert all(f"Видео №{n}" in client.text() for n in range(1, 5))
    await client.say(f"/start archive_{issue}")
    (sent,) = media_calls(client)
    assert type(sent).__name__ == "CopyMessage" and sent.protect_content is True


@respx.mock
async def test_three_videos_still_come_to_the_chat(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _buy(client, sessionmaker, 3, POSTS)
    assert IN_ARCHIVE not in client.text()
    assert media_calls(client)  # the first video is on its way, the queue sends the rest
    assert await counts(sessionmaker) == (1, 3, 3)


@respx.mock
async def test_links_that_are_not_channel_posts_are_shown_as_before(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    links = [f"https://mega.nz/file/v{n}#key" for n in range(1, 6)]
    await _buy(client, sessionmaker, 4, links)
    assert IN_ARCHIVE not in client.text()
    assert sum(link in client.text() for link in links) == 4


async def test_an_order_already_queued_to_the_chat_is_shown_as_it_was_delivered(
    sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        order = Order(
            user_id=USER_ID,
            product_name="🎬 Видео ×4",
            price_cents=400,
            total_cents=400,
            status="delivered",
            content="\n".join(POSTS[:4]),
            source="video",
        )
        session.add(order)
        await session.flush()
        for position, url in enumerate(POSTS[:4]):
            session.add(VideoDelivery(order_id=order.id, position=position, url=url, status="sent"))
        await session.commit()
        shown = await order_screen(uow, bot, order, admin=True)
    assert "Видео уже в чате с ботом" in shown.text and IN_ARCHIVE not in shown.text
