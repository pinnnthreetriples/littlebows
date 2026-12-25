"""One live screen per chat: every new screen replaces the previous one, so the chat never piles up.

Each chat remembers the ids of its current screen and of the messages that belong to it (a hint
under it, a copy of the text being edited). Whatever shows next removes them."""

import asyncio
import logging
from contextlib import suppress
from time import time
from typing import Any
from weakref import WeakValueDictionary

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.storage.base import BaseStorage, StorageKey
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import ReplyKeyboardMarkup

from shop_bot.keyboards.builder import cb, to_markup
from shop_bot.keyboards.callbacks import NavCb
from shop_bot.services.i18n import mark, t
from shop_bot.services.passing import is_passing
from shop_bot.services.render import Rows
from shop_bot.services.web_scope import in_web

logger = logging.getLogger(__name__)
MENU_BUTTON = mark("🏠 В меню")
PINNED_MAX = 20  # per chat; the oldest pinned message turns back into an ordinary one
MENU_NOTED = 10 * 60  # seconds before a pressed key is noted again (menu_keys.STALE is a day)


def _own(destiny: str) -> str:
    """The web chat's screens are another chat's: its message ids are not Telegram's."""
    return f"web_{destiny}" if in_web() else destiny


class ScreenSlots:
    """Kept in the FSM storage under its own destiny: clearing a wizard's state keeps the screen."""

    def __init__(self) -> None:
        self.storage: BaseStorage = MemoryStorage()
        self.bot_id = 0

    def bind(self, storage: BaseStorage, bot_id: int) -> None:
        self.storage, self.bot_id = storage, bot_id

    def _key(self, chat_id: int) -> StorageKey:
        return StorageKey(
            bot_id=self.bot_id, chat_id=chat_id, user_id=chat_id, destiny=_own("screen")
        )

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
        return StorageKey(
            bot_id=self.bot_id, chat_id=chat_id, user_id=chat_id, destiny=_own("pinned")
        )

    async def pinned(self, chat_id: int, message_id: int) -> bool:
        """A message that is not a screen: it stays in the chat whatever shows next, and a
        button under it opens its screen as a new message instead of editing it away."""
        if message_id == await self.menu(chat_id):  # however many were pinned after it
            return True
        return message_id in (await self.storage.get_data(self._pins(chat_id))).get("ids", [])

    async def pin(self, chat_id: int, message_id: int, on: bool = True) -> None:
        ids = (await self.storage.get_data(self._pins(chat_id))).get("ids", [])
        ids = [i for i in ids if i != message_id] + ([message_id] if on else [])
        await self.storage.set_data(self._pins(chat_id), {"ids": ids[-PINNED_MAX:]})

    def _menu(self, chat_id: int) -> StorageKey:
        return StorageKey(
            bot_id=self.bot_id, chat_id=chat_id, user_id=chat_id, destiny=_own("menu")
        )

    async def menu(self, chat_id: int) -> int | None:
        """The message that brought the keys under the chat (Rendered.reply_keyboard)."""
        found = (await self.storage.get_data(self._menu(chat_id))).get("id")
        return int(found) if found is not None else None

    async def set_menu(self, chat_id: int, message_id: int) -> None:
        await self.storage.set_data(self._menu(chat_id), {"id": message_id, "at": int(time())})

    async def menu_used(self, chat_id: int) -> None:
        """A key was pressed: the keys are there. Not every tap notes it: a note is a write."""
        found, age = await self.menu(chat_id), await self.menu_age(chat_id)
        if found is not None and age is not None and age > MENU_NOTED:
            await self.set_menu(chat_id, found)

    async def menu_age(self, chat_id: int) -> float | None:
        """Seconds since the keys were brought or used; None when no message is known to hold them."""
        found = await self.storage.get_data(self._menu(chat_id))
        return time() - found.get("at", 0) if found.get("id") is not None else None

    async def add(self, chat_id: int, message_id: int) -> None:
        """A message that belongs to the current screen and leaves together with it."""
        await self.keep(chat_id, [*await self.ids(chat_id), message_id], await self.tag(chat_id))


SLOTS = ScreenSlots()
# One change of the keys at a time in a chat; a lock lives while someone holds or waits for it.
_carrying: WeakValueDictionary[int, asyncio.Lock] = WeakValueDictionary()


async def drop(bot: Bot, chat_id: int, ids: list[int]) -> None:
    for message_id in ids:
        if await SLOTS.pinned(chat_id, message_id):
            continue
        # Bots cannot delete messages older than 48 hours; such a leftover simply stays.
        try:
            await bot.delete_message(chat_id, message_id)
        except TelegramAPIError as error:
            if is_passing(error):  # not a refusal: it leaves with the next screen
                await SLOTS.add(chat_id, message_id)


async def carry_menu(bot: Bot, chat_id: int, message_id: int) -> None:
    """`message_id` brought the keys under the chat. Telegram takes the keys away together with
    the message that brought them, so it stays (pinned: never deleted, never edited into another
    screen) until the next one brings them; then the older one goes, and the chat has one. Two may be sent
    at once (the background job and /start): the later message has the keys, whoever ends first."""
    async with _carrying.setdefault(chat_id, asyncio.Lock()):
        old = await SLOTS.menu(chat_id)
        if old is not None and old > message_id and not in_web():
            message_id, old = old, message_id
        await SLOTS.pin(chat_id, message_id)
        await SLOTS.set_menu(chat_id, message_id)
        if old is not None and old != message_id:
            await SLOTS.pin(chat_id, old, on=False)
            with suppress(TelegramAPIError):
                await bot.delete_message(chat_id, old)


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
    A note that brings the keys under the chat (`reply_markup`) stays instead: `carry_menu`."""
    markup = reply_markup or to_markup(rows or [])
    message = await bot.send_message(chat_id, text, reply_markup=markup, parse_mode=parse_mode)
    if reply_markup is not None:
        await carry_menu(bot, chat_id, message.message_id)
        return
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
    with a way back to the menu. False when Telegram could not answer now (passing.py): worth
    another try. True when there is nothing to try again: it went out, or the chat refused it."""
    rows = [*(rows or []), [cb(t(MENU_BUTTON), NavCb(key="main").pack())]]
    try:
        message = await bot.send_message(
            chat_id, text, reply_markup=to_markup(rows), parse_mode=parse_mode, **kw
        )
    except TelegramAPIError as error:
        logger.info("Chat %s unreachable: %s", chat_id, error)
        return not is_passing(error)
    await take_over(bot, chat_id, message.message_id)
    return True
