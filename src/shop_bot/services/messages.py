"""Sending and editing a screen as a message, with the retries Telegram's quirks need."""

import logging
from dataclasses import replace
from typing import Any

from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.types import (
    InlineKeyboardMarkup,
    InputMediaAnimation,
    InputMediaPhoto,
    InputMediaVideo,
    LinkPreviewOptions,
    Message,
)

from shop_bot.keyboards.builder import to_markup
from shop_bot.services import uploads
from shop_bot.services.identity import is_web_guest
from shop_bot.services.render import BLANK, EMPTY_TEXT, Media, Rendered
from shop_bot.services.rich import rich_html, rich_message
from shop_bot.services.web_scope import in_web

logger = logging.getLogger(__name__)
FALLBACK_TEXT = "·"


def rich_of(screen: Rendered, chat_id: int = 0) -> str | None:
    """The screen's rich markup; None for a plain one (media, no parts, a changed text, a site
    guest, or a message that does not go rich)."""
    if (
        screen.media
        or screen.rich is None
        or not screen.navigated
        or in_web()
        or is_web_guest(chat_id)
    ):  # the site's page draws plain messages
        return None
    return rich_html(screen.rich, screen.text)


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
    return _without_icons(screen) or _without_media(screen)


def _without_media(screen: Rendered) -> Rendered | None:
    """A file id Telegram no longer knows (a new bot token) must not break the screen: the
    text goes out alone."""
    if screen.media is None:
        return None
    return replace(screen, media=None, photo=None, text=screen.text or EMPTY_TEXT)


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
    if screen.media:
        return await send_media(bot, chat_id, screen)
    html = rich_of(screen, chat_id)
    if html:
        try:
            return await bot.send_rich_message(
                chat_id=chat_id,
                rich_message=rich_message(html),
                reply_markup=to_markup(screen.rows) or screen.reply_keyboard,
            )
        except TelegramBadRequest as error:
            logger.warning("Telegram rejected the rich screen, sending it plain: %s", error)
    return await bot.send_message(
        chat_id,
        screen.text,
        entities=screen.entities,
        reply_markup=to_markup(screen.rows) or screen.reply_keyboard,
        parse_mode=None,
        link_preview_options=preview_of(screen),
    )


def has_media(message: Message) -> bool:
    """Whether the message carries a picture, GIF or video (the three kinds a screen can hold)."""
    return bool(message.photo or message.animation or message.video)


def _flags(media: Media) -> dict[str, Any]:
    """Telegram takes the display options only when they are on."""
    return {
        "has_spoiler": media.spoiler or None,
        "show_caption_above_media": media.caption_above or None,
    }


async def send_media(bot: Bot, chat_id: int, screen: Rendered) -> Message:
    """The screen as a photo, GIF or video with its text as the caption."""
    media = screen.media
    if media is None:
        raise ValueError("the screen has no media")
    sender = {"animation": bot.send_animation, "video": bot.send_video}.get(
        media.kind, bot.send_photo
    )
    options: dict[str, Any] = _flags(media) | {
        "caption": screen.text,
        "caption_entities": screen.entities,
        "reply_markup": to_markup(screen.rows) or screen.reply_keyboard,
        "parse_mode": None,
    }
    sent = await sender(chat_id, uploads.source(media), **options)
    uploads.note(media, sent)
    return sent


def input_media(screen: Rendered) -> InputMediaPhoto | InputMediaAnimation | InputMediaVideo:
    """The screen's media as the replacement for the media of a message (editMessageMedia)."""
    media = screen.media
    if media is None:
        raise ValueError("the screen has no media")
    kind = {"animation": InputMediaAnimation, "video": InputMediaVideo}.get(
        media.kind, InputMediaPhoto
    )
    options: dict[str, Any] = _flags(media) | {
        "caption": screen.text,
        "caption_entities": screen.entities,
        "parse_mode": None,
    }
    return kind(media=uploads.source(media), **options)


async def edit_by_id(bot: Bot, chat_id: int, message_id: int, screen: Rendered) -> bool:
    """Edits the chat's screen in place; False when it cannot be (gone, or media and text differ)."""
    markup = to_markup(screen.rows)
    try:
        if screen.media:
            edited = await bot.edit_message_media(
                media=input_media(screen),
                chat_id=chat_id,
                message_id=message_id,
                reply_markup=markup,
            )
            uploads.note(screen.media, edited)
        else:
            await edit_text(bot, chat_id, message_id, screen, markup)
    except TelegramBadRequest as error:
        return "not modified" in str(error)
    return True


async def edit_text(
    bot: Bot,
    chat_id: int,
    message_id: int,
    screen: Rendered,
    markup: InlineKeyboardMarkup | None,
) -> None:
    """Puts a screen without media into a text message, as a rich one when the screen is. A
    refusal is raised: the caller sends the screen anew, where the plain one is the fallback."""
    html = rich_of(screen, chat_id)
    if html:
        await bot.edit_message_text(
            chat_id=chat_id,
            message_id=message_id,
            rich_message=rich_message(html),
            reply_markup=markup,
        )
        return
    await bot.edit_message_text(
        screen.text,
        chat_id=chat_id,
        message_id=message_id,
        entities=screen.entities,
        reply_markup=markup,
        parse_mode=None,
        link_preview_options=preview_of(screen),
    )
