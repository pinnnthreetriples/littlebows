"""The keys under the chat, built from the buttons of the «main» screen, and their return to a
chat that has lost them.

Telegram takes the keys away together with the message that brought them, and tells the bot
nothing about it. They come back in three ways:
- `restore`, in the background: a client's chat with no message known to hold them (the bot used
  to delete it) gets a silent note with the keys, without waiting for a press;
- `bring_back`, with the next screen: the same, and also when a button is pressed under a message
  and the keys have shown no sign of life for `STALE` (a cleared chat looks no different to the bot);
- a typed text the bot does not know is answered with the keys (handlers/user/navigation.py)."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramRetryAfter
from aiogram.types import ReplyKeyboardMarkup

from shop_bot.config import Settings
from shop_bot.keyboards.builder import main_keyboard
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.live_screen import SLOTS, carry_menu
from shop_bot.services.render import build_rows

logger = logging.getLogger(__name__)
MAIN = "main"
ADMIN_BUTTON = "⚙️ Админка"
# Carries the menu under the chat when the screen itself has inline buttons.
MENU_NOTE = mark("⌨️ Меню — кнопками внизу.")
STALE = 24 * 60 * 60  # seconds
PER_TICK = 20
_checked: set[int] = set()  # chats `restore` is done with until the next start of the bot


def opens_screen(button: object) -> bool:
    return getattr(button, "action", "").partition(":")[0] in ("sys", "screen")


async def menu_keyboard(uow: Uow, is_admin: bool = False) -> ReplyKeyboardMarkup:
    """The keys under the chat: one for every button of «main» that opens a screen."""
    screen = await uow.screens.get(MAIN)
    buttons = screen.buttons if screen is not None else []
    keys = build_rows([b for b in buttons if opens_screen(b)], 0, {})
    return main_keyboard(keys, ADMIN_BUTTON if is_admin else None)


async def missing(chat_id: int, pressed: bool) -> bool:
    """Whether the chat should get the keys again. `pressed`: a button under a message was
    pressed, not a key, so the keys may be gone if nobody has used them for long."""
    age = await SLOTS.menu_age(chat_id)
    return age is None or (pressed and age > STALE)


async def restore(uow: Uow, bot: Bot, config: Settings) -> None:
    """The keys for clients who have none, at most PER_TICK a tick, without a sound."""
    skip = {*await admins.all_ids(uow, config), *_checked}
    sent = 0
    for user_id, lang in await uow.users.with_language():
        if user_id in skip:
            continue
        if sent >= PER_TICK:
            return
        if await SLOTS.menu(user_id) is None:
            sent += 1
            with using(lang or BASE):
                text, keys = t(MENU_NOTE), await menu_keyboard(uow)
            try:
                note = await bot.send_message(
                    user_id, text, reply_markup=keys, disable_notification=True
                )
            except TelegramRetryAfter:
                return  # the rest wait for the next tick
            except TelegramAPIError as error:
                logger.info("Menu for %s not sent: %s", user_id, error)
            else:
                await carry_menu(bot, user_id, note.message_id)
        _checked.add(user_id)
