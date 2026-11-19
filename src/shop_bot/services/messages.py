"""Sending and editing a screen as a message, with the retries Telegram's quirks need."""

import logging
from dataclasses import replace

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import InputMediaPhoto, LinkPreviewOptions, Message

from shop_bot.keyboards.builder import to_markup
from shop_bot.services.render import BLANK, Rendered

logger = logging.getLogger(__name__)
FALLBACK_TEXT = "·"


def preview_of(screen: Rendered) -> LinkPreviewOptions | None:
    return LinkPreviewOptions(is_disabled=True) if screen.no_preview else None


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
    markup = to_markup(screen.rows) or screen.reply_keyboard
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
        chat_id,
        screen.text,
        entities=screen.entities,
        reply_markup=markup,
        parse_mode=None,
        link_preview_options=preview_of(screen),
    )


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
                link_preview_options=preview_of(screen),
            )
    except TelegramBadRequest as error:
        return "not modified" in str(error)
    return True
