import asyncio
from typing import TYPE_CHECKING

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, Message, ReplyKeyboardMarkup

from shop_bot.keyboards.builder import to_markup
from shop_bot.services import uploads
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.live_screen import SLOTS, carry_menu, hint, take_over
from shop_bot.services.menu_keys import MENU_NOTE
from shop_bot.services.messages import edit_by_id, edit_text, has_media, input_media, send
from shop_bot.services.render import Rendered

if TYPE_CHECKING:  # context.py imports this module
    from shop_bot.handlers.context import Ctx

__all__ = ["MENU_NOTE", "edit_by_id", "send", "show"]


async def _edit(message: Message, screen: Rendered) -> bool:
    """Edits the message in place; False when it needs another kind of message: text and media
    never swap in place, a photo, a GIF and a video do."""
    markup = to_markup(screen.rows)
    if screen.media and has_media(message):
        edited = await message.edit_media(media=input_media(screen), reply_markup=markup)
        uploads.note(screen.media, edited)
        return True
    if not screen.media and not has_media(message):
        await edit_text(event_bot(message), message.chat.id, message.message_id, screen, markup)
        return True
    return False


async def _try_edit(message: Message, screen: Rendered) -> bool:
    try:
        return await _edit(message, screen)
    except TelegramBadRequest as error:
        return "not modified" in str(error)


async def _send_new(bot: Bot, chat_id: int, screen: Rendered) -> None:
    """The screen as a new message in place of the old one. One that brings the keys under the
    chat stays as long as they do (live_screen.carry_menu)."""
    sent = await send(bot, chat_id, screen)
    if screen.reply_keyboard is not None and not screen.rows:
        await carry_menu(bot, chat_id, sent.message_id)
    await take_over(bot, chat_id, sent.message_id, screen.live)


async def _replace(query: CallbackQuery, screen: Rendered, bot: Bot) -> None:
    message = query.message
    chat_id = query.from_user.id
    if not screen.live:
        await SLOTS.release(chat_id)
    if isinstance(message, Message) and await SLOTS.pinned(chat_id, message.message_id):
        # A button under a notification that stays in the chat: the screen comes as a new message.
        await _send_new(bot, chat_id, screen)
        return
    if isinstance(message, Message):
        if not screen.fresh and await _try_edit(message, screen):
            await take_over(bot, chat_id, message.message_id, screen.live)
            return
        await _send_new(bot, chat_id, screen)
        await _safe_delete(message)
        return
    await _send_new(bot, chat_id, screen)


async def put_screen(bot: Bot, chat_id: int, screen: Rendered) -> None:
    """Shows `screen` in place of the chat's current one, without a button press to edit."""
    if not screen.live:
        await SLOTS.release(chat_id)
    ids = await SLOTS.ids(chat_id)
    if (
        ids
        and not screen.fresh
        and not await SLOTS.pinned(chat_id, ids[0])
        and await edit_by_id(bot, chat_id, ids[0], screen)
    ):
        await take_over(bot, chat_id, ids[0], screen.live)
        return
    await _send_new(bot, chat_id, screen)


def event_bot(event: Message | CallbackQuery) -> Bot:
    """The bot that delivered the update; aiogram always sets it on updates it dispatches."""
    if event.bot is None:
        raise RuntimeError("update is not bound to a bot")
    return event.bot


async def show(
    event: Message | CallbackQuery,
    screen: Rendered,
    ctx: "Ctx",
    toast: str | None = None,
    keep_input: bool = False,
) -> None:
    """The next screen. A typed message is consumed: it is deleted unless `keep_input`
    (a broadcast draft is copied from the admin's own message later, so it must stay).

    What the handler wrote is committed before Telegram is asked: an open write holds SQLite's
    one writer lock, and everyone else would wait for Telegram's answer to this person. The
    background work of that write (a translation, a broadcast) starts after the screen."""
    await ctx.uow.save()
    try:
        await _show(event, screen, ctx.bot, toast, keep_input)
    finally:
        await ctx.uow.commit()


async def refuse(query: CallbackQuery, ctx: "Ctx", notice: Notice) -> None:
    """A press that cannot be done, said in an alert; committed first, as in `show`."""
    await ctx.uow.commit()
    await query.answer(str(notice), show_alert=True)


async def _show(
    event: Message | CallbackQuery,
    screen: Rendered,
    bot: Bot,
    toast: str | None,
    keep_input: bool,
) -> None:
    screen.navigated = True  # services/render.py: the screens of the navigation go rich
    # A keyboard can only be set on a new message, so the screen that carries it is sent anew.
    screen.fresh = screen.fresh or (screen.reply_keyboard is not None and not screen.rows)
    if isinstance(event, CallbackQuery):
        # The button spinner lasts until the answer: send it alongside the edit, not after it.
        answer = asyncio.ensure_future(event.answer(toast or screen.toast))
        try:
            await _replace(event, screen, bot)
        finally:
            await answer
        await _menu_note(bot, event.from_user.id, screen)
        return
    if not keep_input:
        await _safe_delete(event)
    await put_screen(bot, event.chat.id, screen)
    await _menu_note(bot, event.chat.id, screen)


async def _menu_note(bot: Bot, chat_id: int, screen: Rendered) -> None:
    if screen.reply_keyboard is not None and screen.rows:
        await hint(bot, chat_id, t(MENU_NOTE), reply_markup=screen.reply_keyboard)


async def reply_hint(
    message: Message,
    text: str,
    parse_mode: str | None = None,
    keys: ReplyKeyboardMarkup | None = None,
) -> None:
    """Answers a typed message with a note under the current screen: the input is removed,
    the note leaves with the next screen (one that brings the menu's `keys` stays with them).
    For wrong input and short confirmations."""
    await _safe_delete(message)
    bot = event_bot(message)
    await hint(bot, message.chat.id, text, parse_mode=parse_mode, reply_markup=keys)


async def _safe_delete(message: Message) -> None:
    if await SLOTS.pinned(message.chat.id, message.message_id):
        return
    try:
        await message.delete()
    except TelegramBadRequest:
        return
