import asyncio
import logging
from dataclasses import replace

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, InputMediaPhoto, Message

from shop_bot.keyboards.builder import to_markup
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


async def _replace(query: CallbackQuery, screen: Rendered, bot: Bot) -> None:
    message = query.message
    if isinstance(message, Message):
        if not screen.fresh and await _try_edit(message, screen):
            return
        await send(bot, query.from_user.id, screen)
        await _safe_delete(message)
        return
    await send(bot, query.from_user.id, screen)


async def show(
    event: Message | CallbackQuery, screen: Rendered, bot: Bot, toast: str | None = None
) -> None:
    if isinstance(event, CallbackQuery):
        # The button spinner lasts until the answer: send it alongside the edit, not after it.
        answer = asyncio.ensure_future(event.answer(toast))
        try:
            await _replace(event, screen, bot)
        finally:
            await answer
        return
    await send(bot, event.chat.id, screen)


async def _safe_delete(message: Message) -> None:
    try:
        await message.delete()
    except TelegramBadRequest:
        return
