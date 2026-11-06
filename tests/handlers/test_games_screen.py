import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter

URL = "https://games.test"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        webapp_url=URL,
    )


async def _enable_wheel(maker: async_sessionmaker, prize: bool = True) -> None:
    async with maker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        game.enabled = True
        if prize:
            (tier, *_) = await uow.games.tiers(game.id)
            await uow.games.add_prize(tier.id, 1)
        await uow.commit()


def _web_apps(client: Chatter) -> list[tuple[str, str]]:
    return [
        (b.text, b.web_app.url)
        for row in client.markup().inline_keyboard
        for b in row
        if b.web_app is not None
    ]


async def test_games_screen_opens_the_mini_app(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker)
    await client.say("/start")
    await client.press("🎰 Испытать удачу")
    assert client.text().startswith("🎰 Испытай удачу")
    assert "Игры скоро" not in client.text()
    assert _web_apps(client) == [("🎮 Играть", URL)]
    assert "Назад" in client.buttons()
    await client.press("Назад")
    assert "🎰 Испытать удачу" in client.buttons()


async def test_no_enabled_game_means_no_play_button(client: Chatter) -> None:
    await client.say("/start")
    await client.press("🎰 Испытать удачу")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []
    assert client.buttons() == ["Назад"]


async def test_an_enabled_game_without_prizes_has_no_play_button(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _enable_wheel(sessionmaker, prize=False)
    await client.say("/start")
    await client.press("🎰 Испытать удачу")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []


async def test_no_address_means_no_play_button(
    client: Chatter, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _enable_wheel(sessionmaker)
    config.webapp_url = ""
    await client.say("/start")
    await client.press("🎰 Испытать удачу")
    assert "Игры скоро появятся" in client.text()
    assert _web_apps(client) == []
