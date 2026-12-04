"""The picture of a screen, sent by an admin in a direct message.

A modal cannot carry a file, so «🖼 Картинка» makes the bot wait: the admin's next message with
an image (in the bot's DM) is the new picture. A screen keeps a Telegram `file_id`, which
Telegram shows as is and Discord shows through the photo cache (photos.py), so the image goes
through the Telegram bot once, to the main admin's chat, and is deleted from there again (as
`restore.py` does for the pictures of a backup). The new picture is shown in a preview with
«Сохранить» and «Отмена» like in Telegram."""

import logging
import time
from contextlib import suppress
from typing import Protocol

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import BufferedInputFile

from shop_bot.config import Settings
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.gate import allowed
from shop_bot.discord_ui.admin.runtime import edit_lang, tg_ctx
from shop_bot.discord_ui.reply import Notice, Reply
from shop_bot.handlers.admin.screen_pending import pending_from, screen_or_fail
from shop_bot.handlers.admin.screen_pending import preview as preview_screen
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import using

log = logging.getLogger(__name__)

WAIT = 600  # seconds the bot waits for the picture
MAX_BYTES = 10 * 1024 * 1024  # what Telegram takes as a photo
_waiting: dict[int, tuple[int, float]] = {}  # admin -> (screen, when the wait is over)


class Image(Protocol):
    """What of a Discord attachment is used."""

    content_type: str | None
    size: int

    async def read(self) -> bytes: ...


def wait(user_id: int, screen_id: int) -> None:
    _waiting[user_id] = (screen_id, time.monotonic() + WAIT)


def cancel(user_id: int) -> None:
    _waiting.pop(user_id, None)


def waiting(user_id: int) -> int | None:
    """The screen whose picture the admin was asked for, while the wait lasts."""
    found = _waiting.get(user_id)
    if found is None:
        return None
    if found[1] < time.monotonic():
        del _waiting[user_id]
        return None
    return found[0]


def pick(images: list[Image]) -> Image | None:
    return next((i for i in images if (i.content_type or "").startswith("image/")), None)


async def to_file_id(bot: Bot, chat_id: int, data: bytes) -> str:
    """The Telegram file_id of the image: it is sent to `chat_id` and removed again."""
    try:
        sent = await bot.send_photo(
            chat_id, BufferedInputFile(data, filename="screen.jpg"), disable_notification=True
        )
    except TelegramAPIError as error:
        raise ServiceNotice(f"Telegram не принял картинку: {error.message}") from error
    if not sent.photo:
        raise ServiceNotice("Telegram не принял картинку: пришлите обычное изображение.")
    with suppress(TelegramAPIError):
        await bot.delete_message(chat_id, sent.message_id)
    return sent.photo[-1].file_id


async def preview(
    uow: Uow, config: Settings, bot: Bot, user_id: int, screen_id: int, image: Image
) -> Reply:
    """The screen with the image as it would look, ready to be saved or dropped."""
    if config.main_admin_id is None:
        raise ServiceNotice("Нужен главный админ в Telegram: через его чат загружается картинка.")
    if image.size > MAX_BYTES:
        raise ServiceNotice("Картинка больше 10 МБ: Telegram её не примет. Пришлите поменьше.")
    tg = tg_ctx(uow, config, user_id)
    screen = await screen_or_fail(tg, screen_id)
    file_id = await to_file_id(bot, config.main_admin_id, await image.read())
    pending = pending_from(screen) | {"photo": file_id, "kind": "photo"}
    await tg.put(pending=pending)
    return finalize(await preview_screen(tg, screen, pending))


async def take(
    uow: Uow, config: Settings | None, bot: Bot | None, user_id: int, images: list[Image], lang: str
) -> Reply | None:
    """The preview of the picture an admin just sent; None when nobody waits for one from them
    (the message is then an ordinary one). A message without an image keeps the wait."""
    screen_id = waiting(user_id)
    if screen_id is None:
        return None
    if config is None or not await allowed(uow, config, user_id):
        cancel(user_id)
        return None
    image = pick(images)
    if image is None:
        return Notice("Жду картинку: отправьте её как изображение, а не текстом или файлом.")
    cancel(user_id)
    if bot is None:
        return Notice("Telegram-бот недоступен: картинку загрузить нельзя.")
    try:
        with using(await edit_lang(uow, user_id, lang)):
            return await preview(uow, config, bot, user_id, screen_id, image)
    except ServiceNotice as notice:
        return Notice(str(notice))
