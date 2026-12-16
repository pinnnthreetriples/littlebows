import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import reminder
from shop_bot.services.games.reminder import send_reminders
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter

URL = "https://games.test"
BUY = "🎟 Купить попытки"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        webapp_url=URL,
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )


async def _only_wheel(maker: async_sessionmaker, prize: bool = True, links: int = 3) -> None:
    """Only the wheel is on, with one prize of one video (or none) and `links` videos."""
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
        await uow.commit()


def _web_apps(client: Chatter) -> list[tuple[str, str]]:
    return [
        (b.text, b.web_app.url)
        for row in client.markup().inline_keyboard
        for b in row
        if b.web_app is not None
    ]


async def test_games_screen_opens_the_mini_app_and_offers_tries(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.text().startswith("🎡 Колесо удачи")
    assert "Игры скоро" not in client.text() and "Попыток на счёте" not in client.text()
    assert _web_apps(client) == [("🎮 Играть", URL)]
    assert client.buttons() == ["🎮 Играть", BUY, "Назад"]
    await client.press("Назад")
    assert client.text().startswith("Выбери раздел")


async def test_on_the_play_button_opens_the_new_game(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("new_games_enabled", "1")
        await uow.commit()
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert _web_apps(client) == [("🎮 Играть", f"{URL}/next/")]


async def test_with_the_wheel_off_the_play_button_keeps_the_old_game(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """The new Mini App is the wheel only: another enabled game is played in the old one."""
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("new_games_enabled", "1")
        for game in await uow.games.games():
            game.enabled = game.kind != "wheel"
        await uow.commit()
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert _web_apps(client) == [("🎮 Играть", URL)]


async def test_a_player_keeps_the_old_game_while_the_switch_is_off(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        assert not await Uow(session).settings.get_bool("new_games_enabled")
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert _web_apps(client) == [("🎮 Играть", URL)]


async def test_without_an_address_the_owner_has_no_new_game_button(
    admin: Chatter, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    config.webapp_url = ""
    await _only_wheel(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert "🎮 Открыть новую игру (проверка)" not in admin.buttons()
    assert _web_apps(admin) == []


async def test_the_owner_opens_the_new_game_while_it_is_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert ("🎮 Открыть новую игру (проверка)", f"{URL}/next/?intro=1") in _web_apps(admin)
    await admin.say("/start")
    await admin.tap("🍀 Зона удачи")
    assert _web_apps(admin) == [("🎮 Играть", URL)]


async def test_the_games_screen_shows_the_bought_tries(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _only_wheel(sessionmaker)
    async with sessionmaker() as session:
        session.add(User(id=USER_ID, first_name="t", game_tries=3, lang="ru"))
        await session.commit()
    await client.say("/start")
    await client.tap("🍀 Зона удачи")
    assert client.text().endswith("Попыток на счёте: 3")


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
    await client.press(BUY)
    assert client.text().startswith("🎟 Попытки в играх\n\nКаждый день")
    assert client.buttons() == [
        "1 попытка — 25 ⭐ ($0.50)",
        "5 попыток — 125 ⭐ ($2.50)",
        "10 попыток — 250 ⭐ ($5)",
        "Назад",
    ]
    await client.press("5 попыток")
    assert client.text().startswith("Попытки в играх: 5\n⭐ 125 · 💲 $2.50\n\nВыбери способ")
    assert "💲 Оплатить CryptoBot" in client.buttons() and "🏷 Ввести промокод" in client.buttons()
    await client.press("Назад")  # back from the payment screen to the packs, as with videos
    assert client.text().startswith("🎟 Попытки в играх\n\nКаждый день")
    assert client.buttons()[0] == "1 попытка — 25 ⭐ ($0.50)"
    await client.press("Назад")
    assert client.text().startswith("🎡 Колесо удачи")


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
    sent = [c for c in client.session.calls if type(c).__name__ == "SendMessage"][-1]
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
