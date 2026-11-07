"""«⚙️ Настройки» → «💳 Оплата»: the owner connects another Stars bot by its token, live."""

import asyncio
from collections.abc import AsyncIterator
from typing import Any

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest, TelegramUnauthorizedError
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import settings as settings_screen
from shop_bot.main import build_dispatcher, stars_token
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import method_is_on
from shop_bot.services.stars_bot import SETTING, StarsBot
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession

NEW_TOKEN = "3:newbot"  # noqa: S105 - fake test token
OLD_TOKEN = "2:stars"  # noqa: S105
SHOP_BOT_TOKEN = "1:test"  # noqa: S105
REVOKED_TOKEN = "4:revoked"  # noqa: S105
PAY = ["⚙️ Настройки", "💳 Оплата"]
CONNECT = "🔑 Подключить бота для звёзд"
CHANGE = "🔑 Сменить бота для звёзд"


class TrackedSession(RecordingSession):
    closed = False

    async def close(self) -> None:
        self.closed = True


class UndeletableSession(RecordingSession):
    """Telegram refuses to delete the message with the token (too old, no rights)."""

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "DeleteMessage" and method.message_id == 77:
            raise TelegramBadRequest(method=method, message="message can't be deleted")
        return await super().make_request(bot, method, timeout)


class SilentSession(RecordingSession):
    """A Telegram that never answers getMe."""

    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "GetMe":
            await asyncio.sleep(30)
        return await super().make_request(bot, method, timeout)


class RevokedSession(TrackedSession):
    async def make_request(self, bot: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "GetMe":
            raise TelegramUnauthorizedError(method=method, message="Unauthorized")
        return await super().make_request(bot, method, timeout)


@pytest.fixture
def made() -> dict[str, Bot]:
    return {}


@pytest.fixture
def stars(made: dict[str, Bot]) -> StarsBot:
    def make(token: str) -> Bot:
        session = RevokedSession() if token == REVOKED_TOKEN else TrackedSession()
        made[token] = Bot(token, session=session)
        return made[token]

    return StarsBot(make=make)


@pytest.fixture
def dp(config: Settings, sessionmaker: async_sessionmaker, stars: StarsBot):
    return build_dispatcher(config, sessionmaker, stars)


@pytest.fixture(autouse=True)
async def _close_bots(made: dict[str, Bot]) -> AsyncIterator[None]:
    yield
    for bot in made.values():
        await bot.session.close()


async def _saved(sessionmaker: async_sessionmaker) -> str:
    async with sessionmaker() as session:
        return await Uow(session).settings.get(SETTING)


def _links(chatter: Chatter) -> list[str]:
    markup = chatter.markup()
    assert isinstance(markup, InlineKeyboardMarkup)
    return [b.url for row in markup.inline_keyboard for b in row if b.url]


def _deleted(chatter: Chatter) -> list[int]:
    return [c.message_id for c in chatter.session.calls if type(c).__name__ == "DeleteMessage"]


async def _open_prompt(admin: Chatter, label: str) -> None:
    await admin.say("/admin")
    for step in PAY:
        await admin.press(step)
    await admin.press(label)


async def test_without_a_stars_bot_the_panel_offers_to_connect_one(admin: Chatter) -> None:
    await admin.say("/admin")
    for step in PAY:
        await admin.press(step)
    assert "Бот для оплаты звёздами: не подключён" in admin.text()
    assert CONNECT in admin.buttons() and not _links(admin)


async def test_a_connected_stars_bot_is_shown_with_a_link_to_it(
    admin: Chatter, stars: StarsBot, made: dict[str, Bot]
) -> None:
    await stars.attach(Bot(OLD_TOKEN, session=RecordingSession()))
    assert stars.bot is not None
    made[OLD_TOKEN] = stars.bot
    await admin.say("/admin")
    for step in PAY:
        await admin.press(step)
    assert "Бот для оплаты звёздами: @shop_test_bot" in admin.text()
    assert CHANGE in admin.buttons() and "➡️ Перейти в @shop_test_bot" in admin.buttons()
    assert _links(admin) == ["https://t.me/shop_test_bot"]


async def test_a_new_token_connects_the_bot_at_once_and_is_kept(
    admin: Chatter, stars: StarsBot, made: dict[str, Bot], sessionmaker: async_sessionmaker
) -> None:
    await _open_prompt(admin, CONNECT)
    assert "Сообщение с токеном я удалю" in admin.text()
    await admin.say(NEW_TOKEN, message_id=77)
    assert stars.bot is made[NEW_TOKEN]
    assert await _saved(sessionmaker) == NEW_TOKEN
    assert "✅ Бот для оплаты звёздами подключён" in admin.text()
    assert "Бот для оплаты звёздами: @shop_test_bot" in admin.text()
    assert _links(admin) == ["https://t.me/shop_test_bot"]
    assert 77 in _deleted(admin)
    assert NEW_TOKEN not in admin.text()


async def test_stars_are_on_for_the_shop_as_soon_as_a_bot_is_connected(
    admin: Chatter, stars: StarsBot, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        assert not await method_is_on(uow, config, "stars", stars.bot)
        await _open_prompt(admin, CONNECT)
        await admin.say(NEW_TOKEN)
        assert await method_is_on(uow, config, "stars", stars.bot)


@pytest.mark.parametrize(
    ("token", "complaint"),
    [
        ("not a token", "не похоже на токен"),
        ("", "не похоже на токен"),
        (SHOP_BOT_TOKEN, "основной бот магазина"),
        (REVOKED_TOKEN, "не принял этот токен"),
    ],
)
async def test_a_bad_token_is_refused_and_nothing_changes(
    admin: Chatter,
    stars: StarsBot,
    sessionmaker: async_sessionmaker,
    made: dict[str, Bot],
    token: str,
    complaint: str,
) -> None:
    await _open_prompt(admin, CONNECT)
    await admin.say(token or " ", message_id=77)
    assert complaint in admin.text() and "Отмена" in admin.text()
    assert 77 in _deleted(admin)  # a wrong token does not stay in the chat either
    assert stars.bot is None
    assert await _saved(sessionmaker) == ""


async def test_the_bot_that_is_already_connected_is_refused(
    admin: Chatter, stars: StarsBot, made: dict[str, Bot]
) -> None:
    await _open_prompt(admin, CONNECT)
    await admin.say(NEW_TOKEN)
    connected = stars.bot
    assert connected is not None
    await admin.press(CHANGE)
    await admin.say(NEW_TOKEN)
    assert "уже подключён" in admin.text()
    assert stars.bot is connected


async def test_cancel_leaves_the_stars_bot_alone(admin: Chatter, stars: StarsBot) -> None:
    await _open_prompt(admin, CONNECT)
    await admin.press("Отмена")
    assert admin.text().startswith("💳 Оплата")
    await admin.say(NEW_TOKEN)  # no longer a token the bot waits for
    assert stars.bot is None


async def test_a_token_saved_in_the_panel_wins_over_the_env_file(
    config: Settings, sessionmaker: async_sessionmaker
) -> None:
    config = Settings(bot_token=SHOP_BOT_TOKEN, stars_bot_token=OLD_TOKEN)
    assert await stars_token(config, sessionmaker) == OLD_TOKEN
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(SETTING, NEW_TOKEN)
        await uow.commit()
    assert await stars_token(config, sessionmaker) == NEW_TOKEN


async def test_without_any_token_there_is_no_stars_bot(
    config: Settings, sessionmaker: async_sessionmaker
) -> None:
    assert await stars_token(config, sessionmaker) == ""


async def test_the_same_bot_with_a_reissued_token_is_accepted(
    admin: Chatter, stars: StarsBot, made: dict[str, Bot], sessionmaker: async_sessionmaker
) -> None:
    await _open_prompt(admin, CONNECT)
    await admin.say("3:first-token")
    await admin.press(CHANGE)
    await admin.say("3:second-token")  # BotFather gave the same bot a new token
    assert stars.bot is made["3:second-token"]
    assert await _saved(sessionmaker) == "3:second-token"


async def test_a_message_that_cannot_be_deleted_comes_with_a_warning(
    dp, admin: Chatter, stars: StarsBot
) -> None:
    shaky = Bot(SHOP_BOT_TOKEN, session=UndeletableSession())
    chatter = Chatter(dp, shaky, shaky.session, ADMIN_ID)  # type: ignore[arg-type]
    try:
        await _open_prompt(chatter, CONNECT)
        await chatter.say(NEW_TOKEN, message_id=77)
        assert "удалите его сами" in chatter.text()
        assert "✅ Бот для оплаты звёздами подключён" in chatter.text()
    finally:
        await shaky.session.close()


async def test_a_database_failure_keeps_the_old_bot_and_closes_the_new_one(
    admin: Chatter,
    stars: StarsBot,
    made: dict[str, Bot],
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(*_args: object) -> None:
        raise SQLAlchemyError("database is locked")

    await _open_prompt(admin, CONNECT)
    monkeypatch.setattr(SettingsRepo, "set", broken)
    await admin.say(NEW_TOKEN)
    assert "Не удалось сохранить токен" in admin.text()
    assert stars.bot is None and await _saved(sessionmaker) == ""
    session: Any = made[NEW_TOKEN].session
    assert session.closed


async def test_the_panel_does_not_wait_for_a_silent_telegram(
    admin: Chatter, stars: StarsBot, made: dict[str, Bot], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings_screen, "ME_SECONDS", 0.05)
    silent = Bot(OLD_TOKEN, session=SilentSession())
    made[OLD_TOKEN] = silent
    await stars.attach(silent)
    await admin.say("/admin")
    for step in PAY:
        await admin.press(step)
    assert "Telegram не ответил, имя неизвестно" in admin.text()
    assert CHANGE in admin.buttons() and not _links(admin)
