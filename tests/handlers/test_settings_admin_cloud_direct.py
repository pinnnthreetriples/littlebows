"""«☁️ Облако Mail.ru»: the panel, the switch-off and the typed values, called straight."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import cloud_settings as cloud
from shop_bot.handlers.admin.common import handle_input
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from tests.handlers.direct_ctx import calls, direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

HELPER = 77


class Undeletable(RecordingSession):
    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "DeleteMessage":
            raise TelegramBadRequest(method=method, message="message can't be deleted")
        return await super().make_request(bot, method, timeout)


SECRET = "app-pass-123"  # noqa: S105 - fake test value


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


def _labels(rendered) -> list[str]:
    return [spec.text for row in rendered.rows for spec in row]


async def test_the_panel_follows_what_is_filled_in(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        empty = await cloud.cloud_panel(ctx)
        assert "Логин: не задан" in empty.text and "импорт выключен" in empty.text
        assert "🗑 Отключить" not in _labels(empty)
        await ctx.uow.settings.set(LOGIN_KEY, "shop@mail.ru")
        half = await cloud.cloud_panel(ctx, "Ок. ")
        assert half.text.startswith("Ок. ☁️") and "Логин: shop@mail.ru" in half.text
        assert "Пароль приложения: не задан" in half.text and "🗑 Отключить" in _labels(half)
        await ctx.uow.settings.set(PASSWORD_KEY, SECRET)
        full = await cloud.cloud_panel(ctx)
        assert "готово к импорту" in full.text and SECRET not in full.text


async def test_the_account_is_asked_for_and_switched_off(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.uow.settings.set(LOGIN_KEY, "shop@mail.ru")
        await ctx.uow.settings.set(PASSWORD_KEY, SECRET)
        ask = await cloud.cloud_section(ctx, AdmCb(section="cloud", action="ask", value="login"))
        assert "полный адрес почты" in ask.text
        assert (await ctx.get("admin_input"))["kind"] == "cloud_login"
        off = await cloud.cloud_section(ctx, AdmCb(section="cloud", action="clear"))
        assert off.text.startswith("Аккаунт Облака отключён.")
        assert await ctx.uow.settings.get(LOGIN_KEY) == ""
        assert await ctx.uow.settings.get(PASSWORD_KEY) == ""


@pytest.mark.parametrize("kind", ["cloud_login", "cloud_password"])
async def test_a_helper_cannot_type_the_account(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, kind: str
) -> None:
    async with direct(sessionmaker, config, bot, HELPER) as ctx:
        await ctx.put(admin_input={"kind": kind})
        data = {"bot": bot, "uow": ctx.uow, "state": ctx.state, "config": config}
        await handle_input(typed(bot, "shop@mail.ru", HELPER), **data, edit_mode=False)
        assert calls(bot, "SendMessage")[-1].text == "Аккаунт Облака меняет только главный админ."
        assert await ctx.uow.settings.get(LOGIN_KEY) == ""
        assert await ctx.uow.settings.get(PASSWORD_KEY) == ""


@pytest.mark.parametrize("login", ["shop", "a b@mail.ru", "x" * 100 + "@mail.ru"])
async def test_a_bad_login_is_refused(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, login: str
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        with pytest.raises(Notice, match="полный адрес почты"):
            await cloud.on_login(typed(bot, login), ctx, {})
        assert await ctx.uow.settings.get(LOGIN_KEY) == ""


async def test_a_good_login_and_password_are_saved_and_the_password_message_deleted(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await cloud.on_login(typed(bot, " shop@mail.ru "), ctx, {})
        await cloud.on_password(typed(bot, SECRET, message_id=55), ctx, {})
        assert await ctx.uow.settings.get(LOGIN_KEY) == "shop@mail.ru"
        assert await ctx.uow.settings.get(PASSWORD_KEY) == SECRET
    assert 55 in [c.message_id for c in calls(bot, "DeleteMessage")]
    assert not [c for c in calls(bot, "SendMessage") if SECRET in (c.text or "")]


@pytest.mark.parametrize("password", ["", "p" * 201])
async def test_a_bad_password_is_refused_and_its_message_still_deleted(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, password: str
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        with pytest.raises(Notice, match="от 1 до 200 символов"):
            await cloud.on_password(typed(bot, password, message_id=56), ctx, {})
        assert await ctx.uow.settings.get(PASSWORD_KEY) == ""
    assert [c.message_id for c in calls(bot, "DeleteMessage")] == [56]


async def test_the_panel_opens_by_default_and_the_password_message_that_stays_is_flagged(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    shop = Bot(TEST_TOKEN, session=Undeletable())
    async with direct(sessionmaker, config, shop) as ctx:
        panel = await cloud.cloud_section(ctx, AdmCb(section="cloud"))
        assert panel.text.startswith("☁️ Облако Mail.ru")
        await cloud.on_password(typed(shop, SECRET), ctx, {})
    assert "удалите его сами" in calls(shop, "SendMessage")[-1].text
