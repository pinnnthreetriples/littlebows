import asyncio

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, InputMediaPhoto, Message

from shop_bot.keyboards.builder import to_markup
from shop_bot.services.live_screen import SLOTS, hint, take_over
from shop_bot.services.messages import edit_by_id, send
from shop_bot.services.render import Rendered
from shop_bot.services.widgets.entry import leave as leave_widget

__all__ = ["MENU_NOTE", "edit_by_id", "send", "show"]

# Carries the menu under the chat when the screen itself has inline buttons (an admin's edit rows).
MENU_NOTE = "⌨️ Меню — кнопками внизу."


async def _edit(message: Message, screen: Rendered) -> bool:
    markup = to_markup(screen.rows)
    if screen.photo and message.photo:
        media = InputMediaPhoto(
            media=screen.photo,
            caption=screen.text,
            caption_entities=screen.entities,
            parse_mode=None,
        )
        await message.edit_media(media=media, reply_markup=markup)
        return True
    if not screen.photo and not message.photo:
        await message.edit_text(
            screen.text, entities=screen.entities, reply_markup=markup, parse_mode=None
        )
        return True
    return False


async def _try_edit(message: Message, screen: Rendered) -> bool:
    try:
        return await _edit(message, screen)
    except TelegramBadRequest as error:
        return "not modified" in str(error)


async def _replace(query: CallbackQuery, screen: Rendered, bot: Bot) -> None:
    message = query.message
    chat_id = query.from_user.id
    left_widget = await leave_widget(chat_id)  # a widget cannot be edited into another screen
    screen.fresh = screen.fresh or left_widget
    if not screen.live:
        await SLOTS.release(chat_id)
    if isinstance(message, Message) and await SLOTS.pinned(chat_id, message.message_id):
        # A button under a notification that stays in the chat: the screen comes as a new message.
        sent = await send(bot, chat_id, screen)
        await take_over(bot, chat_id, sent.message_id, screen.live)
        return
    if isinstance(message, Message):
        if not screen.fresh and await _try_edit(message, screen):
            await take_over(bot, chat_id, message.message_id, screen.live)
            return
        sent = await send(bot, chat_id, screen)
        await take_over(bot, chat_id, sent.message_id, screen.live)
        await _safe_delete(message)
        return
    sent = await send(bot, chat_id, screen)
    await take_over(bot, chat_id, sent.message_id, screen.live)


async def put_screen(bot: Bot, chat_id: int, screen: Rendered) -> None:
    """Shows `screen` in place of the chat's current one, without a button press to edit."""
    left_widget = await leave_widget(chat_id)
    screen.fresh = screen.fresh or left_widget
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
    sent = await send(bot, chat_id, screen)
    await take_over(bot, chat_id, sent.message_id, screen.live)


def event_bot(event: Message | CallbackQuery) -> Bot:
    """The bot that delivered the update; aiogram always sets it on updates it dispatches."""
    if event.bot is None:
        raise RuntimeError("update is not bound to a bot")
    return event.bot


async def show(
    event: Message | CallbackQuery,
    screen: Rendered,
    bot: Bot,
    toast: str | None = None,
    keep_input: bool = False,
) -> None:
    """The next screen. A typed message is consumed: it is deleted unless `keep_input`
    (a broadcast draft is copied from the admin's own message later, so it must stay)."""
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


async def consume(event: Message | CallbackQuery) -> None:
    """A view sent its own message: the press is answered, a typed message is removed."""
    if isinstance(event, CallbackQuery):
        await event.answer()
    else:
        await _safe_delete(event)


async def _menu_note(bot: Bot, chat_id: int, screen: Rendered) -> None:
    if screen.reply_keyboard is not None and screen.rows:
        await hint(bot, chat_id, MENU_NOTE, reply_markup=screen.reply_keyboard)


async def reply_hint(message: Message, text: str, parse_mode: str | None = None) -> None:
    """Answers a typed message with a note under the current screen: the input is removed,
    the note leaves with the next screen. For wrong input and short confirmations."""
    await _safe_delete(message)
    await hint(event_bot(message), message.chat.id, text, parse_mode=parse_mode)


async def _safe_delete(message: Message) -> None:
    if await SLOTS.pinned(message.chat.id, message.message_id):
        return
    try:
        await message.delete()
    except TelegramBadRequest:
        return
