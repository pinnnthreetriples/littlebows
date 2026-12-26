import pytest
from aiogram import Bot
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import reminder, tries, wallet
from shop_bot.services.games.reminder import send_reminders
from shop_bot.services.payables import pay_arg
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

URL = "https://games.test"
GAME = f"{URL}/next/"
PLAY, WITHDRAW, TRIES = "▶️ Играть", "💸 Вывести", "🎟 Купить попытки"
NOT_OPEN = "Войди в секретную комнату, чтобы открыть вывод звёзд"
PROFILE = (
    "<h3>🍀 Зона удачи</h3><p>⭐ Звёзды — <b>{stars}</b><br>🔑 Ключи — <b>{keys}</b></p>"
    f"<blockquote>{NOT_OPEN}</blockquote>"
)
OPEN_WITHDRAW = (WITHDRAW, f"{GAME}?open=withdraw")


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url=URL,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _only_wheel(
    maker: async_sessionmaker, prize: bool = True, links: int = 3, switch: bool = True
) -> None:
    """Only the wheel is on, with one prize of one video (or none) and `links` videos; `switch`: the
    game is open to the players."""
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links([f"https://mega.nz/{n}" for n in range(links)])
        for game in await uow.games.games():
            game.enabled = game.kind == "wheel"
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        tier = await uow.games.main_tier()
        for old in await uow.games.prizes(tier.id):
            await uow.games.delete_prize(old.id)
        if prize:
            await uow.games.add_prize(tier.id, 1)
        await uow.settings.set("new_games_enabled", "1" if switch else "0")
        await uow.commit()


def _web_apps(client: Chatter) -> list[tuple[str, str]]:
    return [
        (b.text, b.web_app.url)
        for row in client.markup().inline_keyboard
        for b in row
        if b.web_app is not None
    ]


async def test_games_screen_is_the_profile_that_opens_the_mini_app(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """«🎟 Купить попытки» sells them here in the chat; «Вывести» opens the game at the stars withdrawal."""
    await _only_wheel(sessionmaker)
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.rich() == PROFILE.format(stars=0, keys=0)
    assert _web_apps(client) == [OPEN_WITHDRAW, (PLAY, GAME)]
    assert client.buttons() == [WITHDRAW, TRIES, PLAY, "Назад"]
    await client.press("Назад")
    assert client.text().startswith("Выбери раздел")


@pytest.mark.parametrize("off", ["switch", "wheel"])
async def test_closed_a_player_reads_that_the_game_opens_soon(
    client: Chatter, sessionmaker: async_sessionmaker, off: str
) -> None:
    """Nobody lands on an empty page: «Играть» opens nothing and no tries are sold meanwhile."""
    await _only_wheel(sessionmaker, switch=off != "switch")
    if off == "wheel":  # another enabled game changes nothing: the Mini App is the wheel only
        async with sessionmaker() as session:
            uow = Uow(session)
            for game in await uow.games.games():
                game.enabled = game.kind != "wheel"
            await uow.commit()
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.text() == "🛠 Идут технические работы\n\nСкоро вернёмся. Твои попытки сохранятся."
    assert client.buttons() == ["Назад"] and _web_apps(client) == []
    # buttons of older messages: the packs, one of them, «🎟 5 попыток» of the newbie's offer, a pack of stars,
    # and the payment screens of both, with their ways to pay
    screens = ("tries:0", "tries_buy:5", "offer_tries:0", "stars_topup:0", "stars_pack:100")
    goods = (pay_arg(tries.KIND, 5), pay_arg(wallet.KIND, 100))
    ways = ("pay_methods", "pay_stars", "pay_crypto", "pay_free", "pay_account", "pay_account_buy")
    for old in (*screens, *(f"{way}:{arg}" for way in ways for arg in goods)):
        await client.press_data(f"s:{old}")
        assert client.text().startswith("🛠 Идут технические работы"), old
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count(Invoice.id))) == 0
    await client.press("Назад")
    assert client.text().startswith("Выбери раздел")


async def test_without_an_address_the_owner_has_no_game_button(
    admin: Chatter, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    config.webapp_url = ""
    await _only_wheel(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert "🎮 Открыть игру (проверка)" not in admin.buttons()
    assert _web_apps(admin) == []


async def test_the_owner_opens_the_game_while_it_is_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker, switch=False)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert ("🎮 Открыть игру (проверка)", f"{URL}/next/?intro=1") in _web_apps(admin)
    await admin.say("/start")
    await admin.tap("🍀 Зона удачи")
    assert _web_apps(admin) == [OPEN_WITHDRAW, (PLAY, GAME)]


async def test_the_profile_shows_the_players_stars_and_keys(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="t", game_stars=600, game_keys=2, lang="ru"))
        await session.commit()
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.rich() == PROFILE.format(stars=600, keys=2)


async def test_no_playable_game_means_no_play_and_no_buy_button(client: Chatter) -> None:
    await client.say("/start")  # the archive is empty: there is nothing to win
    await client.tap("🍀 Зона удачи")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []
    assert client.buttons() == ["Назад"]


async def test_an_enabled_game_without_prizes_has_no_play_button(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker, prize=False)
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []


async def test_no_address_means_no_play_button(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _only_wheel(sessionmaker)
    config.webapp_url = ""
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []


async def test_buying_tries_in_the_bot_goes_through_the_common_payment_screen(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    await client.press_data("s:tries:0")  # still offered by the newbie's messages
    assert client.text().startswith("🎟 Попытки в играх\n\nКаждый день")
    assert client.buttons() == [
        "1 попытка — 25 ⭐ ($0.50)",
        "5 попыток — 122 ⭐ ($2.43) · −3%",
        "10 попыток — 238 ⭐ ($4.75) · −5%",
        "25 попыток — 588 ⭐ ($11.75) · −6%",
        "50 попыток — 1150 ⭐ ($23) · −8%",
        "100 попыток — 2250 ⭐ ($45) · −10%",
        "Назад",
    ]
    await client.press("5 попыток")
    assert client.text().startswith("Попытки в играх: 5\n⭐ 122 · 💲 $2.43\n\nВыбери способ")
    assert "💲 Оплатить CryptoBot" in client.buttons() and "🏷 Ввести промокод" in client.buttons()
    await client.press("Назад")  # back from the payment screen to the packs, as with videos
    assert client.text().startswith("🎟 Попытки в играх\n\nКаждый день")
    assert client.buttons()[0] == "1 попытка — 25 ⭐ ($0.50)"
    await client.press("Назад")
    assert client.text().startswith("🍀 Зона удачи\n\n⭐ Звёзды")


async def test_a_stale_pack_button_is_refused(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    await client.say("/start")
    await client.press_data("s:tries_buy:7")
    assert "Выбери пакет" in client.alerts()[-1]


async def test_the_reminder_has_only_play_and_legacy_callbacks_still_work(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(reminder, "SEND_DELAY", 0.0)
    await _only_wheel(sessionmaker)
    await client.say("/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        old = GamePlay(
            user_id=USER_ID, game_id=wheel.id, free=True, day="2000-01-01", request_id="old-play"
        )
        session.add(old)
        await uow.settings.set("luck_reminder_hour", "0")  # due at any time of the real day
        await session.commit()
        assert await send_reminders(uow, bot, config) == 1
    sent = [
        c for c in client.session.calls if type(c).__name__ in ("SendMessage", "SendRichMessage")
    ][-1]
    client.last = client.session._message_for(sent)
    assert client.text() == "🍀 Бесплатная попытка снова доступна"
    assert client.buttons() == ["🎮 Играть"]
    await client.press_data("s:luck_remind_off:0")
    assert client.buttons() == ["🎮 Играть"]
    assert client.alerts()[-1] == "Напоминания выключены."
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.luck_reminder is False
    await client.press_data("s:luck_remind_on:0")
    assert client.buttons() == ["🎮 Играть"]
    assert client.alerts()[-1] == "Напоминания включены."
    async with sessionmaker() as session:
        user = await Uow(session).users.get(USER_ID)
        assert user is not None and user.luck_reminder is True
