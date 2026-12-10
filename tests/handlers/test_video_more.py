"""«🎬 Ещё 2 видео — цена»: the green button under bought videos, one tap from the payment
screen of two more."""

import pytest
import respx
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.identity import DISCORD_MIN
from shop_bot.services.lifetime import utc_now
from shop_bot.services.personal_discount import SCENARIO, grant
from shop_bot.services.videos import more_rows, order_screen
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

LINKS = [f"https://mega.nz/file/v{n}#key" for n in range(1, 4)]
CRYPTO = "💲 Оплатить CryptoBot"
MORE = "🎬 Ещё 2 видео — 160⭐"
REST = ["📂МОЙ АРХИВ📂", "🏠 В главное меню"]


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def _buy_one(client: Chatter, maker: async_sessionmaker, fake: FakeCryptoBot) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links(LINKS)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        await uow.commit()
    await client.say("/start")
    await client.open_videos()
    await client.press("1 видео")
    await client.press(CRYPTO)
    fake.statuses["1"] = "paid"
    await client.press("🔄 Проверить оплату")
    assert "Ваши видео" in client.text()


@respx.mock
async def test_bought_videos_offer_two_more_at_one_tap(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _buy_one(client, sessionmaker, FakeCryptoBot())
    assert client.buttons() == [MORE, *REST]
    assert client.markup().inline_keyboard[0][0].style == "success"
    await client.press(MORE)
    await client.press(CRYPTO)
    assert client.text().startswith("Счёт: $2.")


@respx.mock
async def test_the_button_is_gone_when_two_cannot_be_bought(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _set(sessionmaker, video_options="1,5", video_min="3")
    await _buy_one(client, sessionmaker, FakeCryptoBot())
    assert client.buttons() == REST


async def test_the_price_is_the_one_the_buyer_will_pay(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        assert [[b.text for b in row] for row in await more_rows(uow, USER_ID)] == [[MORE]]
        assert await grant(uow, USER_ID, utc_now(), SCENARIO)  # 50% off the first purchase
        assert (await more_rows(uow, USER_ID))[0][0].text == "🎬 Ещё 2 видео — 80⭐"
        await uow.settings.set("video_price_stars", "0")
        assert await more_rows(uow, USER_ID) == []  # no Stars price, nothing to promise
        await uow.settings.set("video_price_stars", "80")
        assert await more_rows(uow, DISCORD_MIN) == []  # Discord pays no Stars


async def test_won_videos_get_no_offer(sessionmaker: async_sessionmaker, bot: Bot) -> None:
    order = Order(
        user_id=USER_ID,
        product_name="🎬 Видео ×1",
        price_cents=0,
        total_cents=0,
        status="delivered",
        content=LINKS[0],
    )
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "tester", "Тест", None)
        session.add(order)
        await session.commit()
        won = await order_screen(uow, bot, order)
        bought = await order_screen(uow, bot, order, offer=True)
    assert [b.text for row in won.rows for b in row] == REST
    assert [b.text for row in bought.rows for b in row] == [MORE, *REST]
