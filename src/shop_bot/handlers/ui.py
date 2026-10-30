import asyncio
import logging
from dataclasses import replace

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, InputMediaPhoto, Message

from shop_bot.keyboards.builder import to_markup
from shop_bot.services.live_screen import SLOTS, hint, take_over
from shop_bot.services.render import BLANK, Rendered

logger = logging.getLogger(__name__)
FALLBACK_TEXT = "·"


def _without_icons(screen: Rendered) -> Rendered | None:
    if not any(spec.icon for row in screen.rows for spec in row):
        return None
    rows = [
        [replace(spec, icon=None, text="·" if spec.text == BLANK else spec.text) for spec in row]
        for row in screen.rows
    ]
    return replace(screen, rows=rows)


def _fallback(screen: Rendered, error: TelegramBadRequest) -> Rendered | None:
    if "MESSAGE_EMPTY" in str(error) or "must be non-empty" in str(error):
        return replace(screen, text=FALLBACK_TEXT, entities=[])
    return _without_icons(screen)


async def send(bot: Bot, chat_id: int, screen: Rendered) -> Message:
    for _attempt in range(3):
        try:
            return await _send(bot, chat_id, screen)
        except TelegramBadRequest as error:
            retry = _fallback(screen, error)
            if retry is None or retry == screen:
                raise
            logger.warning("Telegram rejected the screen, retrying simpler: %s", error)
            screen = retry
    return await _send(bot, chat_id, screen)


async def _send(bot: Bot, chat_id: int, screen: Rendered) -> Message:
    markup = to_markup(screen.rows)
    if screen.photo:
        return await bot.send_photo(
            chat_id,
            screen.photo,
            caption=screen.text,
            caption_entities=screen.entities,
            reply_markup=markup,
            parse_mode=None,
        )
    return await bot.send_message(
        chat_id, screen.text, entities=screen.entities, reply_markup=markup, parse_mode=None
    )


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


async def edit_by_id(bot: Bot, chat_id: int, message_id: int, screen: Rendered) -> bool:
    """Edits the chat's screen in place; False when it cannot be (gone, or photo and text differ)."""
    markup = to_markup(screen.rows)
    try:
        if screen.photo:
            media = InputMediaPhoto(
                media=screen.photo,
                caption=screen.text,
                caption_entities=screen.entities,
                parse_mode=None,
            )
            await bot.edit_message_media(
                media=media, chat_id=chat_id, message_id=message_id, reply_markup=markup
            )
        else:
            await bot.edit_message_text(
                screen.text,
                chat_id=chat_id,
                message_id=message_id,
                entities=screen.entities,
                reply_markup=markup,
                parse_mode=None,
            )
    except TelegramBadRequest as error:
        return "not modified" in str(error)
    return True


async def _replace(query: CallbackQuery, screen: Rendered, bot: Bot) -> None:
    message = query.message
    chat_id = query.from_user.id
    if not screen.live:
        await SLOTS.release(chat_id)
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
    if not screen.live:
        await SLOTS.release(chat_id)
    ids = await SLOTS.ids(chat_id)
    if ids and not screen.fresh and await edit_by_id(bot, chat_id, ids[0], screen):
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
    if isinstance(event, CallbackQuery):
        # The button spinner lasts until the answer: send it alongside the edit, not after it.
        answer = asyncio.ensure_future(event.answer(toast or screen.toast))
        try:
            await _replace(event, screen, bot)
        finally:
            await answer
        return
    if not keep_input:
        await _safe_delete(event)
    await put_screen(bot, event.chat.id, screen)


async def reply_hint(message: Message, text: str, parse_mode: str | None = None) -> None:
    """Answers a typed message with a note under the current screen: the input is removed,
    the note leaves with the next screen. For wrong input and short confirmations."""
    await _safe_delete(message)
    await hint(event_bot(message), message.chat.id, text, parse_mode=parse_mode)


async def _safe_delete(message: Message) -> None:
    try:
        await message.delete()
    except TelegramBadRequest:
        return
