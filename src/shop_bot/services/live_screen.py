"""One live screen per chat: every new screen replaces the previous one, so the chat never piles up.

Each chat remembers the ids of its current screen and of the messages that belong to it (a hint
under it, a copy of the text being edited). Whatever shows next removes them."""

import logging
from asyncio import Task, current_task
from contextlib import suppress
from contextvars import ContextVar
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.storage.base import BaseStorage, StorageKey
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import ReplyKeyboardMarkup
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.keyboards.callbacks import NavCb
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rows

logger = logging.getLogger(__name__)
MENU_BUTTON = mark("🏠 В меню")
PINNED_MAX = 20  # per chat; the oldest pinned message turns back into an ordinary one
SCREEN_UOW: ContextVar[tuple[Uow, Task | None] | None] = ContextVar("screen_uow", default=None)


class ScreenSlots:
    """Kept in the FSM storage under its own destiny: clearing a wizard's state keeps the screen."""

    def __init__(self) -> None:
        self.storage: BaseStorage = MemoryStorage()
        self.bot_id = 0
        self.maker: async_sessionmaker[AsyncSession] | None = None

    def bind(
        self,
        storage: BaseStorage,
        bot_id: int,
        maker: async_sessionmaker[AsyncSession] | None = None,
    ) -> None:
        self.storage, self.bot_id = storage, bot_id
        self.maker = maker

    def _key(self, chat_id: int) -> StorageKey:
        return StorageKey(bot_id=self.bot_id, chat_id=chat_id, user_id=chat_id, destiny="screen")

    async def ids(self, chat_id: int) -> list[int]:
        return [int(i) for i in (await self.storage.get_data(self._key(chat_id))).get("ids", [])]

    async def tag(self, chat_id: int) -> str | None:
        """What the current screen is, for screens that update themselves; None for the rest."""
        tag = (await self.storage.get_data(self._key(chat_id))).get("tag")
        return tag if isinstance(tag, str) else None

    async def keep(self, chat_id: int, ids: list[int], tag: str | None = None) -> None:
        """Every new screen goes through here, so its tag replaces the previous screen's."""
        await self.storage.set_data(self._key(chat_id), {"ids": ids, "tag": tag})

    async def release(self, chat_id: int) -> None:
        """Called before a screen replaces a self-updating one, so that the updater cannot edit
        the old text back over the new screen while the replacement is on its way."""
        if await self.tag(chat_id) is not None:
            await self.keep(chat_id, await self.ids(chat_id))

    def _pins(self, chat_id: int) -> StorageKey:
        return StorageKey(bot_id=self.bot_id, chat_id=chat_id, user_id=chat_id, destiny="pinned")

    async def pinned(self, chat_id: int, message_id: int) -> bool:
        """A message that is not a screen: it stays in the chat whatever shows next, and a
        button under it opens its screen as a new message instead of editing it away."""
        if message_id in (await self.storage.get_data(self._pins(chat_id))).get("ids", []):
            return True
        active = SCREEN_UOW.get()
        if active is not None and active[1] is current_task():
            ref = await active[0].support.telegram_ref(self.bot_id, chat_id, message_id)
            return ref is not None and ref.kind in {"reply", "incoming", "notification"}
        if self.maker is None:
            return False
        async with self.maker() as session:
            ref = await Uow(session).support.telegram_ref(self.bot_id, chat_id, message_id)
            return ref is not None and ref.kind in {"reply", "incoming", "notification"}

    async def pin(self, chat_id: int, message_id: int, on: bool = True) -> None:
        ids = (await self.storage.get_data(self._pins(chat_id))).get("ids", [])
        ids = [i for i in ids if i != message_id] + ([message_id] if on else [])
        await self.storage.set_data(self._pins(chat_id), {"ids": ids[-PINNED_MAX:]})

    async def add(self, chat_id: int, message_id: int) -> None:
        """A message that belongs to the current screen and leaves together with it."""
        await self.keep(chat_id, [*await self.ids(chat_id), message_id], await self.tag(chat_id))


SLOTS = ScreenSlots()


async def drop(bot: Bot, chat_id: int, ids: list[int]) -> None:
    for message_id in ids:
        if await SLOTS.pinned(chat_id, message_id):
            continue
        # Bots cannot delete messages older than 48 hours; such a leftover simply stays.
        with suppress(TelegramAPIError):
            await bot.delete_message(chat_id, message_id)


async def take_over(bot: Bot, chat_id: int, message_id: int, tag: str | None = None) -> None:
    """`message_id` is now the chat's screen; everything the previous screen left goes away."""
    old = await SLOTS.ids(chat_id)
    await SLOTS.keep(chat_id, [message_id], tag)
    await drop(bot, chat_id, [i for i in old if i != message_id])


async def hint(
    bot: Bot,
    chat_id: int,
    text: str,
    rows: Rows | None = None,
    parse_mode: str | None = None,
    reply_markup: ReplyKeyboardMarkup | None = None,
) -> None:
    """A short note under the screen (an input error, a confirmation); the next screen removes it.
    `reply_markup` is for a reply keyboard the note carries (it stays after the note is deleted)."""
    markup = reply_markup or to_markup(rows or [])
    message = await bot.send_message(chat_id, text, reply_markup=markup, parse_mode=parse_mode)
    await SLOTS.add(chat_id, message.message_id)


async def notify(
    bot: Bot,
    chat_id: int,
    text: str,
    rows: Rows | None = None,
    *,
    parse_mode: str | None = None,
    **kw: Any,
) -> bool:
    """A message that arrives on its own (a report, a payment): it takes the screen's place,
    with a way back to the menu. False when the chat is unreachable."""
    rows = [*(rows or []), [cb(t(MENU_BUTTON), NavCb(key="main").pack())]]
    try:
        message = await bot.send_message(
            chat_id, text, reply_markup=to_markup(rows), parse_mode=parse_mode, **kw
        )
    except TelegramAPIError as error:
        logger.info("Chat %s unreachable: %s", chat_id, error)
        return False
    await take_over(bot, chat_id, message.message_id)
    return True
