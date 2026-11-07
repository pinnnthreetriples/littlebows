"""Only the main admin chooses the Stars bot: the stars paid go to it."""

import pytest
from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import adm
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

HELPER = 77  # an admin from the .env list who is not the first one
PAY = ["⚙️ Настройки", "💳 Оплата"]


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture
async def helper(dp, bot: Bot) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    chatter = Chatter(dp, bot, bot.session, HELPER)
    await chatter.say("/admin")
    for step in PAY:
        await chatter.press(step)
    return chatter


async def test_a_helper_admin_sees_the_stars_bot_but_cannot_change_it(helper: Chatter) -> None:
    assert "Бот для оплаты звёздами: не подключён" in helper.text()
    assert not [b for b in helper.buttons() if "🔑" in b]


async def test_a_helper_admin_cannot_open_the_token_prompt_by_hand(helper: Chatter) -> None:
    await helper.press_data(adm("settings", "stars_bot"))
    assert helper.alerts()[-1] == "Бота для оплаты звёздами меняет только главный админ."


async def test_the_main_admin_still_can(dp, bot: Bot) -> None:
    assert isinstance(bot.session, RecordingSession)
    main = Chatter(dp, bot, bot.session, ADMIN_ID)
    await main.say("/admin")
    for step in PAY:
        await main.press(step)
    assert "🔑 Подключить бота для звёзд" in main.buttons()
