"""The keys under the chat, built from the buttons of the «main» screen, and their return to a
chat that has lost them."""

from typing import TYPE_CHECKING

from aiogram.types import CallbackQuery, Message, ReplyKeyboardMarkup

from shop_bot.keyboards.builder import main_keyboard
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.render import Rendered, build_rows
from shop_bot.services.web_scope import in_web

if TYPE_CHECKING:  # context.py imports this module
    from shop_bot.handlers.context import Ctx

MAIN = "main"
ADMIN_BUTTON = "⚙️ Админка"


def opens_screen(button: object) -> bool:
    return getattr(button, "action", "").partition(":")[0] in ("sys", "screen")


async def menu_keyboard(ctx: "Ctx") -> ReplyKeyboardMarkup:
    """The keys under the chat: one for every button of «main» that opens a screen."""
    screen = await ctx.uow.screens.get(MAIN)
    buttons = screen.buttons if screen is not None else []
    keys = build_rows([b for b in buttons if opens_screen(b)], 0, {})
    return main_keyboard(keys, ADMIN_BUTTON if ctx.is_admin else None)


async def bring_back(
    event: Message | CallbackQuery, ctx: "Ctx", key: str, screen: Rendered
) -> None:
    """A client's chat with no message known to hold the keys gets them with the next screen, as
    a note under it (ui.MENU_NOTE): the keys of older chats left with a message the bot deleted.
    Not with the language picker: its answer brings the menu in the chosen language."""
    if ctx.is_admin or in_web() or key == "language" or not screen.rows or screen.reply_keyboard:
        return
    if isinstance(event, Message) and event.chat.id != ctx.user_id:  # a group
        return
    if await SLOTS.menu(ctx.user_id) is None:
        screen.reply_keyboard = await menu_keyboard(ctx)
