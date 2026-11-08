"""«☁️ Облако Mail.ru» in the settings: the account the video import signs in with."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin.common import adm
from shop_bot.repos.uow import Uow
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

HELPER = 77  # an admin from the .env list who is not the first one
SECRET = "app-pass-123"  # noqa: S105 - fake test value


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


async def _saved(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def _open(chatter: Chatter) -> None:
    await chatter.say("/admin")
    await chatter.press("⚙️ Настройки")
    await chatter.press("☁️ Облако Mail.ru")


async def test_the_login_and_the_password_are_saved_and_the_password_is_hidden(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    assert "Логин: не задан" in admin.text() and "импорт выключен" in admin.text()
    await admin.press("👤 Логин")
    await admin.say("shop@mail.ru")
    assert "✅ Логин сохранён" in admin.text() and "Логин: shop@mail.ru" in admin.text()
    await admin.press("🔑 Пароль")
    await admin.say(SECRET, message_id=55)
    assert "✅ Пароль сохранён" in admin.text() and "Пароль приложения: задан" in admin.text()
    assert "готово к импорту" in admin.text()
    deleted = [c for c in admin.session.calls if type(c).__name__ == "DeleteMessage"]
    assert any(c.message_id == 55 for c in deleted)
    assert await _saved(sessionmaker, LOGIN_KEY) == "shop@mail.ru"
    assert await _saved(sessionmaker, PASSWORD_KEY) == SECRET
    shown = [getattr(c, "text", None) or "" for c in admin.session.calls]
    assert not [text for text in shown if SECRET in text]


async def test_a_login_that_is_not_an_address_is_refused(admin: Chatter) -> None:
    await _open(admin)
    await admin.press("👤 Логин")
    await admin.say("shop")
    hints = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert "полный адрес почты" in hints[-1]


async def test_the_account_can_be_switched_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin)
    assert "🗑 Отключить" not in admin.buttons()
    await admin.press("🔑 Пароль")
    await admin.say(SECRET)
    await admin.press("🗑 Отключить")
    assert (
        "Аккаунт Облака отключён" in admin.text() and "Пароль приложения: не задан" in admin.text()
    )
    assert await _saved(sessionmaker, PASSWORD_KEY) == ""


async def test_a_helper_admin_has_no_button_and_cannot_open_it_by_hand(dp, bot: Bot) -> None:
    assert isinstance(bot.session, RecordingSession)
    helper = Chatter(dp, bot, bot.session, HELPER)
    await helper.say("/admin")
    await helper.press("⚙️ Настройки")
    assert "☁️ Облако Mail.ru" not in helper.buttons()
    await helper.press_data(adm("cloud"))
    assert helper.alerts()[-1] == "Аккаунт Облака меняет только главный админ."
