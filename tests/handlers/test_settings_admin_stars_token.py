"""«🔑 Подключить бота для звёзд»: the typed token, called straight."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import settings as screen
from shop_bot.handlers.admin.common import handle_input
from shop_bot.services.errors import Notice
from shop_bot.services.stars_bot import SETTING, StarsBot
from tests.handlers.direct_ctx import calls, direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession

HELPER = 77
NEW_TOKEN = "3:newbot"  # noqa: S105 - fake test token
PAYLOAD = {"kind": "stars_token"}


class Undeletable(RecordingSession):
    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "DeleteMessage":
            raise TelegramBadRequest(method=method, message="message can't be deleted")
        return await super().make_request(bot, method, timeout)


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


@pytest.fixture
async def made() -> AsyncIterator[list[Bot]]:
    bots: list[Bot] = []
    yield bots
    for bot in bots:
        await bot.session.close()


@pytest.fixture
def stars(made: list[Bot]) -> StarsBot:
    def make(token: str) -> Bot:
        made.append(Bot(token, session=RecordingSession()))
        return made[-1]

    return StarsBot(make=make)


async def test_a_good_token_is_connected_and_the_message_with_it_is_deleted(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, stars: StarsBot
) -> None:
    async with direct(sessionmaker, config, bot, stars=stars) as ctx:
        await ctx.put(admin_input=PAYLOAD)
        await screen.on_stars_token(typed(bot, f" {NEW_TOKEN} ", message_id=77), ctx, PAYLOAD)
        assert await ctx.uow.settings.get(SETTING) == NEW_TOKEN
        assert await ctx.get("admin_input") is None
    assert stars.bot is not None and stars.bot.token == NEW_TOKEN
    assert 77 in [c.message_id for c in calls(bot, "DeleteMessage")]
    sent = calls(bot, "SendMessage")[-1].text
    assert "✅ Бот для оплаты звёздами подключён" in sent and NEW_TOKEN not in sent


async def test_the_token_of_the_shop_bot_is_refused(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, stars: StarsBot
) -> None:
    async with direct(sessionmaker, config, bot, stars=stars) as ctx:
        with pytest.raises(Notice, match="основной бот магазина"):
            await screen.on_stars_token(typed(bot, TEST_TOKEN), ctx, PAYLOAD)
    assert stars.bot is None


async def test_a_message_that_cannot_be_deleted_is_flagged_in_the_refusal(
    sessionmaker: async_sessionmaker, config: Settings, stars: StarsBot
) -> None:
    shop = Bot(TEST_TOKEN, session=Undeletable())
    async with direct(sessionmaker, config, shop, stars=stars) as ctx:
        with pytest.raises(Notice, match="Не удалось удалить сообщение с токеном") as refused:
            await screen.on_stars_token(typed(shop, "not a token"), ctx, PAYLOAD)
        assert "не похоже на токен" in str(refused.value)
        await screen.on_stars_token(typed(shop, NEW_TOKEN), ctx, PAYLOAD)
    assert "удалите его сами" in calls(shop, "SendMessage")[-1].text


async def test_a_token_the_database_refuses_leaves_the_old_bot(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    stars: StarsBot,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def refuse(*_: Any) -> None:
        raise Notice("Не удалось сохранить токен: попробуйте ещё раз.")

    monkeypatch.setattr(screen, "switch", refuse)
    async with direct(sessionmaker, config, bot, stars=stars) as ctx:
        with pytest.raises(Notice, match="Не удалось сохранить токен"):
            await screen.on_stars_token(typed(bot, NEW_TOKEN), ctx, PAYLOAD)
    assert stars.bot is None


async def test_a_helper_admin_cannot_send_a_token(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, stars: StarsBot
) -> None:
    async with direct(sessionmaker, config, bot, HELPER, stars) as ctx:
        await ctx.put(admin_input={"kind": "stars_token"})
        data = {"bot": bot, "uow": ctx.uow, "state": ctx.state, "config": config}
        await handle_input(typed(bot, NEW_TOKEN, HELPER), **data, edit_mode=False)
    refusal = "Бота для оплаты звёздами меняет только главный админ."
    assert calls(bot, "SendMessage")[-1].text == refusal
    assert calls(bot, "DeleteMessage") and stars.bot is None  # the token does not stay in the chat
