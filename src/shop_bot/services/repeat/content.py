"""The messages of a repeating broadcast: stored in the database, sent as new messages.

A message is kept as its own content (type, file_id, text, entities), never as a reference to a
chat message of the admin, so it keeps working for weeks. File ids stay valid for the same bot."""

from typing import Any

from aiogram import Bot
from aiogram.types import InlineKeyboardMarkup, Message

from shop_bot.config import Settings
from shop_bot.db.models.repeat import RepeatMessage
from shop_bot.services.broadcast import message_for
from shop_bot.services.entities import dump_entities, load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, LANGS
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.translate import TranslateError, translate_all

Content = dict[str, Any]  # {"kind": "text"|"photo"|"video", "file_id", "text", "entities"}
MAX_TEXT = 4096
MAX_CAPTION = 1024
ICONS = {"text": "📝", "photo": "🖼", "video": "🎬"}
KIND_NAMES = {"text": "текст", "photo": "фото с подписью", "video": "видео с подписью"}


def from_message(message: Message) -> Content:
    """The content of a message the admin sent: text, a photo or a video with its caption."""
    if message.photo:
        kind, file_id = "photo", message.photo[-1].file_id
    elif message.video:
        kind, file_id = "video", message.video.file_id
    elif message.text:
        kind, file_id = "text", None
    else:
        raise Notice("Пришлите текст, фото или видео.")
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities
    limit = MAX_TEXT if kind == "text" else MAX_CAPTION
    if len(text) > limit:
        raise Notice(f"Слишком длинно: {len(text)} знаков, а можно до {limit}.")
    return {"kind": kind, "file_id": file_id, "text": text, "entities": dump_entities(entities)}


def base_of(message: RepeatMessage) -> Content:
    return {
        "kind": message.kind,
        "file_id": message.file_id,
        "text": message.text,
        "entities": message.entities,
    }


def content_for(message: RepeatMessage, lang: str | None) -> Content:
    """The message in the person's language, else in English, else the main one."""
    return message_for(lang, base_of(message), message.variants)


def apply(message: RepeatMessage, content: Content) -> None:
    """Replaces the main content of a message; its variants and buttons stay."""
    message.kind, message.file_id = content["kind"], content["file_id"]
    message.text, message.entities = content["text"], content["entities"]


def label(message: RepeatMessage, width: int = 28) -> str:
    """«🖼 Скидка 20% на всё…»: the message in a few words, for a button."""
    first = (message.text.strip().splitlines() or [""])[0]
    short = first if len(first) <= width else first[: width - 1] + "…"
    return f"{ICONS.get(message.kind, '📝')} {short or KIND_NAMES.get(message.kind, 'сообщение')}"


def variants_line(message: RepeatMessage) -> str:
    flags = " ".join(LANGS[code].split()[0] for code in LANGS if code in message.variants)
    return f"Свой текст есть для: {flags or 'никого — всем уйдёт основное сообщение'}."


async def send(
    bot: Bot, chat_id: int, content: Content, reply: InlineKeyboardMarkup | None
) -> Message:
    """Sends the content as a new message. `parse_mode=None`: the entities carry all formatting."""
    entities = load_entities(content["entities"]) or None
    kind, text = content["kind"], content["text"]
    if kind == "photo":
        return await bot.send_photo(
            chat_id,
            content["file_id"],
            caption=text or None,
            caption_entities=entities,
            reply_markup=reply,
            parse_mode=None,
        )
    if kind == "video":
        return await bot.send_video(
            chat_id,
            content["file_id"],
            caption=text or None,
            caption_entities=entities,
            reply_markup=reply,
            parse_mode=None,
        )
    return await bot.send_message(
        chat_id, text, entities=entities, reply_markup=reply, parse_mode=None
    )


def screen(content: Content, rows: Rows) -> Rendered | None:
    """The content as a message for Discord. A photo goes through the photo bridge; a video is a
    Telegram file that Discord cannot show, so only its caption is sent (None: it has none)."""
    text = content["text"]
    if content["kind"] == "photo":
        return Rendered(
            text=text,
            entities=load_entities(content["entities"]),
            photo=content["file_id"],
            rows=rows,
        )
    if not text.strip():
        return None
    return Rendered(text=text, entities=load_entities(content["entities"]), rows=rows)


async def translate_variants(message: RepeatMessage, config: Settings) -> None:
    """A variant in every language that has none yet: the same media with the machine translation
    of the text or caption (the admin's own variants are not touched)."""
    todo = [code for code in LANGS if code != BASE and code not in message.variants]
    if not message.text.strip() or not todo or not config.auto_translate:
        raise Notice(
            "Переводить нечего: в сообщении нет текста, все языки заполнены или автоперевод выключен."
        )
    try:
        found = await translate_all(message.text, message.entities, config=config, langs=todo)
    except TranslateError as error:
        raise Notice("Переводчик сейчас недоступен, попробуйте позже.") from error
    base = base_of(message)
    message.variants = message.variants | {
        code: base | {"text": item["text"], "entities": item["entities"]}
        for code, item in found.items()
    }
