"""What the Telegram panel code needs and Discord does not have: a context with a bot and the
conversation state the typed inputs used."""

from typing import cast

from aiogram import Bot
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.base import StorageKey
from aiogram.fsm.storage.memory import MemoryStorage
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import edit_lang_key

# The wizards keep a draft between two clicks (the promo code being made). It lives in memory,
# as the Telegram one did before a restart; a lost draft asks to start again.
STORAGE = MemoryStorage()
_bot: list[Bot] = []
_maker: list[async_sessionmaker] = []


NEEDS_TELEGRAM = "Это делается через Telegram-бота, а он сейчас не запущен."


class NoTelegram(RuntimeError):
    """A Telegram section was opened in a process that has no Telegram bot."""


class NoBot:
    """The panel without the Telegram bot: what needs one fails like an unreachable Telegram."""

    def __getattr__(self, name: str) -> object:
        raise NoTelegram(f"the Telegram bot is not available here (.{name})")


def install(bot: Bot | None, maker: async_sessionmaker | None = None) -> None:
    """The Telegram bot of the process (a few screens ask it for its name, a gift of videos
    is sent through it) and the database sessions it sends them with."""
    _bot.clear()
    _maker.clear()
    if bot is not None:
        _bot.append(bot)
    if maker is not None:
        _maker.append(maker)


def has_bot() -> bool:
    return bool(_bot)


def telegram_bot() -> Bot | None:
    return _bot[0] if _bot else None


def tg_ctx(uow: Uow, config: Settings, user_id: int) -> TgCtx:
    """The context the Telegram section handlers take, for the Discord admin `user_id`."""
    key = StorageKey(bot_id=0, chat_id=user_id, user_id=user_id)
    return TgCtx(
        bot=_bot[0] if _bot else cast("Bot", NoBot()),
        uow=uow,
        state=FSMContext(STORAGE, key),
        config=config,
        user_id=user_id,
        edit_mode=False,
        is_admin=True,
        maker=_maker[0] if _maker else None,
    )


async def edit_lang(uow: Uow, user_id: int, default: str) -> str:
    """The language an admin views the shop in («🌐 Язык правки»): the panel's screens and the
    texts it edits are in it, as in Telegram."""
    return await uow.settings.get(edit_lang_key(user_id)) or default
