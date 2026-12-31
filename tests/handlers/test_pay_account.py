"""«Со счёта» in the bot: the first way to pay for a pack of tries, with the stars won in the games. The
screen asks once more, and every «Купить» buys once, whatever the player and Telegram do with it."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from aiogram import Bot, Dispatcher
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Button
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.main import build_dispatcher
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game, tries
from shop_bot.services.games.tries_for_stars import SWITCH
from shop_bot.services.payables import pay_arg
from shop_bot.services.seed_data import SCREENS
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter, RecordingSession
from tests.video_stock import stock

ACCOUNT, CRYPTO, STARS = "💰 Оплатить со счёта", "💲 Оплатить CryptoBot", "⭐ Оплатить звёздами"
PROMO, BACK, OTHER, BUY = "🏷 Ввести промокод", "Назад", "Другой способ", "✅ Купить"
STARS_TOKEN = "2:stars"  # noqa: S105 - fake test token
DONE = "✅ Попытки зачислены!"
FIVE = f"s:pay_methods:{pay_arg(tries.KIND, 5)}"  # the payment screen of the pack of five


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        stars_bot_token=STARS_TOKEN,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


@pytest.fixture
async def dp(config: Settings, sessionmaker: async_sessionmaker) -> AsyncIterator[Dispatcher]:
    stars = Bot(STARS_TOKEN, session=RecordingSession())
    yield build_dispatcher(config, sessionmaker, StarsBot(bot=stars))
    await stars.session.close()


async def _set(maker: async_sessionmaker, **settings: str) -> None:
    async with maker() as session:
        for key, value in settings.items():
            await Uow(session).settings.set(key, value)
        await session.commit()


async def _ready(client: Chatter, maker: async_sessionmaker, stars: int) -> None:
    """The player with `stars` on the account, at the payment screen of five tries."""
    await client.say("/start")
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(new_game.SWITCH, "1")
        if stars:
            await uow.wallet.change(USER_ID, stars, "reelwin", 1)
        await uow.commit()
    await client.press_data(FIVE)


async def _account(maker: async_sessionmaker) -> tuple[int, int, list[int]]:
    """(tries, stars, what each purchase from the account took)."""
    async with maker() as session:
        user = await session.get(User, USER_ID)
        assert user is not None
        taken = select(StarMove.amount).where(StarMove.kind == "tries").order_by(StarMove.id)
        return user.tries_balance, user.game_stars, list(await session.scalars(taken))


async def test_the_ways_to_pay_stand_in_the_owners_order(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 200)
    assert client.buttons() == [ACCOUNT, CRYPTO, STARS, PROMO, BACK]
    assert client.text().startswith("Попытки в играх: 5\n⭐ 122")
    [[account], *_] = client.markup().inline_keyboard
    assert account.style == "success"


async def test_it_asks_once_more_and_then_gives_the_tries(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 200)
    await client.press(ACCOUNT)
    assert client.text().startswith(
        "Попытки в играх: 5\n\nСпишем со счёта: 122 ⭐\nОстанется: 78 ⭐\n\n"
    )
    assert client.buttons() == [BUY, OTHER]
    assert await _account(sessionmaker) == (0, 200, [])
    await client.press(OTHER)
    assert client.buttons()[0] == ACCOUNT
    await client.press(ACCOUNT)
    await client.press(BUY)
    assert client.text() == f"{DONE}\n\nПопыток на счёте: 5"
    assert await _account(sessionmaker) == (5, 78, [-122])
    async with sessionmaker() as session:
        assert (await session.scalars(select(Invoice))).all() == []


async def test_a_second_press_and_an_update_sent_again_buy_nothing_more(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 500)
    await client.press(ACCOUNT)
    data = client.callback_for(BUY)
    await asyncio.gather(*(client.press_data(data) for _ in range(4)))
    assert client.text().startswith(DONE)
    await client.press_data(data)  # the same message, found again later
    assert client.text().startswith(DONE)
    assert await _account(sessionmaker) == (5, 378, [-122])


async def test_a_new_purchase_right_after_the_first_goes_through(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With the pause between two purchases on, as on the server: here each was agreed to apart."""
    monkeypatch.setattr("shop_bot.services.throttle.COOLDOWN_SECONDS", 60)
    await _ready(client, sessionmaker, 300)
    for _ in range(2):
        await client.press_data(FIVE)
        await client.press(ACCOUNT)
        await client.press(BUY)
        assert client.text().startswith(DONE)
    assert await _account(sessionmaker) == (10, 56, [-122, -122])


async def test_too_few_stars_the_button_tells_how_many_are_missing_and_buys_nothing(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 100)
    short = f"{ACCOUNT} · не хватает 22 ⭐"
    assert client.buttons()[0] == short
    assert client.markup().inline_keyboard[0][0].style is None
    await client.press(short)
    assert client.alerts()[-1].startswith("Не хватает 22 ⭐.")
    assert client.buttons()[0] == short  # the screen stays
    assert await _account(sessionmaker) == (0, 100, [])


async def test_another_price_takes_nothing_and_asks_with_the_new_one(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 200)
    await client.press(ACCOUNT)
    await _set(sessionmaker, game_try_price_stars="20")
    await client.press(BUY)
    assert await _account(sessionmaker) == (0, 200, [])
    assert client.alerts()[-1].startswith("Цена попытки изменилась.")
    assert "Спишем со счёта: 97 ⭐" in client.text()
    await client.press(BUY)
    assert await _account(sessionmaker) == (5, 103, [-97])


async def test_stars_gone_meanwhile_lead_back_to_the_ways(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """Taken out or spent on another device while the screen asked."""
    await _ready(client, sessionmaker, 200)
    await client.press(ACCOUNT)
    async with sessionmaker() as session:
        await Uow(session).wallet.change(USER_ID, -150, "withdraw")
        await session.commit()
    await client.press(BUY)
    assert client.alerts()[-1] == "Не хватает звёзд."
    assert client.buttons()[0] == f"{ACCOUNT} · не хватает 72 ⭐"
    assert await _account(sessionmaker) == (0, 50, [])


async def test_switched_off_it_is_not_there_and_an_old_button_buys_nothing(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _ready(client, sessionmaker, 200)
    asks = client.callback_for(ACCOUNT)
    await client.press(ACCOUNT)
    await _set(sessionmaker, **{SWITCH: "0"})
    await client.press(BUY)
    assert client.alerts()[-1].startswith("Оплата со счёта сейчас недоступна.")
    assert client.buttons() == [CRYPTO, STARS, PROMO, BACK]
    await client.press_data(asks)
    assert client.alerts()[-1].startswith("Оплата со счёта сейчас недоступна.")
    assert await _account(sessionmaker) == (0, 200, [])


async def test_alone_it_works_without_any_other_way(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    config.cryptobot_token = None
    await _set(sessionmaker, stars_enabled="0")
    await _ready(client, sessionmaker, 200)
    assert client.buttons() == [ACCOUNT, PROMO, BACK]
    await client.press(ACCOUNT)
    await client.press(BUY)
    assert await _account(sessionmaker) == (5, 78, [-122])


async def test_a_discount_stays_for_a_purchase_with_money(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        session.add(PromoCode(code="TEN", percent=10, scopes=[tries.KEY]))
        await session.commit()
    await _ready(client, sessionmaker, 200)
    await client.press(PROMO)
    await client.say("TEN")
    assert "TEN" in client.text() and client.buttons()[0] == ACCOUNT
    await client.press(ACCOUNT)
    assert "Спишем со счёта: 122 ⭐" in client.text()
    assert "Скидка и промокод со счёта не действуют." in client.text()
    await client.press(BUY)
    assert await _account(sessionmaker) == (5, 78, [-122])
    await client.press_data(FIVE)
    assert "TEN" in client.text()  # not used up


async def test_nothing_is_taken_for_a_button_nobody_made(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """A press can carry any number: another pack, another price, none at all, other goods."""
    await _ready(client, sessionmaker, 2000)
    videos = 1 * 10**12 + 5
    numbers = (0, 5, 7, 122_005, 25_007, 1_005, pay_arg(tries.KIND, 5), videos, 2**63 - 1)
    for number in numbers:
        await client.press_data(f"s:pay_account_buy:{number}")
        if number != 122_005:  # five for 122: the right price, agreed to
            assert await _account(sessionmaker) in ((0, 2000, []), (5, 1878, [-122])), number
    for number in (0, 7, videos, pay_arg(tries.KIND, 7), 2**63 - 1):
        await client.press_data(f"s:pay_account:{number}")
    assert await _account(sessionmaker) == (5, 1878, [-122])


async def test_other_goods_keep_their_screen(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await stock(Uow(session), [f"https://mega.nz/{n}" for n in range(9)])
        await session.commit()
    await _ready(client, sessionmaker, 2000)
    await client.press_data(f"s:pay_methods:{1 * 10**12 + 1}")
    assert client.buttons()[:2] == [STARS, CRYPTO]
    assert ACCOUNT not in client.buttons()


async def test_the_owners_words_stand_on_both_screens(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        for old, new in ((ACCOUNT, "Мой счёт"), (BUY, "Беру")):
            await session.execute(update(Button).where(Button.text == old).values(text=new))
        screen = await Uow(session).screens.get("pay_account")
        assert screen is not None
        screen.text = "Всё верно?"
        await session.commit()
    await _ready(client, sessionmaker, 200)
    await client.press("Мой счёт")
    assert client.text().endswith("Останется: 78 ⭐\n\nВсё верно?")
    await client.press("Беру")
    assert await _account(sessionmaker) == (5, 78, [-122])


async def test_paying_for_tries_from_the_account_is_on_until_the_owner_turns_it_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert "💰 Попытки со счёта: можно купить за выигранные" in admin.text()
    await admin.press("💰 Попытки со счёта: вкл")
    assert "💰 Попытки со счёта: выкл" in admin.buttons()
    assert "💰 Попытки со счёта: нельзя" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("tries_account_enabled") == "0"
    await admin.press("💰 Попытки со счёта: выкл")
    assert "💰 Попытки со счёта: вкл" in admin.buttons()


def test_the_tries_differ_from_the_common_screen_by_the_ways_alone() -> None:
    """Their own screen, so that the rest of the shop keeps its order of buttons."""
    ways = {"sys:pay_account", "sys:pay_crypto", "sys:pay_stars"}

    def others(key: str) -> list[dict]:
        return [btn for row in SCREENS[key]["rows"] for btn in row if btn["action"] not in ways]

    assert others("pay_tries") == others("pay")
    assert SCREENS["pay_tries"]["text"] == SCREENS["pay"]["text"]
