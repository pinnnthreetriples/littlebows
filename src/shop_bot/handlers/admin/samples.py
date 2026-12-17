"""«🎞 Пробники» in the bot: the file the owner sends while the Mini App waits for one, and the
«Отмена» of that wait (services/sample_intake.py). A message no wait is set for passes on to the
other admin handlers untouched."""

from typing import Any

from aiogram import F, Router
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo

from shop_bot.handlers.admin.common import back, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services import sample_intake
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.sample_intake import Incoming, Sender
from shop_bot.services.samples import page_url

OPEN_EDITOR = "✏️ Открыть в редакторе"


async def waiting(message: Message, uow: Uow) -> dict[str, Any] | bool:
    """Passes the admin's file on when a sample waits for it: `sample_wait` for the handler."""
    if message.from_user is None:
        return False
    wait = await sample_intake.get_wait(uow, message.from_user.id)
    return {"sample_wait": wait} if wait else False


def incoming(message: Message) -> Incoming | None:
    caption = message.caption or ""
    if message.video:
        video = message.video
        thumb = video.thumbnail
        return Incoming(
            True,
            video.file_id,
            video.file_size,
            video.mime_type,
            caption,
            thumb.file_id if thumb else None,
            thumb.file_size if thumb else None,
        )
    if message.photo:
        photo = message.photo[-1]  # the biggest size
        return Incoming(False, photo.file_id, photo.file_size, None, caption)
    document = message.document
    if document is None:
        return None
    mime = document.mime_type or ""
    thumb = document.thumbnail
    return Incoming(
        not mime.startswith("image/"),
        document.file_id,
        document.file_size,
        mime,
        caption,
        thumb.file_id if thumb else None,
        thumb.file_size if thumb else None,
    )


async def on_file(message: Message, sample_wait: sample_intake.Wait, **data: Any) -> None:
    file, config = incoming(message), data["config"]
    if file is None or message.from_user is None:
        return
    by = Sender(message.from_user.id, data["bot"], config, data.get("sessionmaker"))
    outcome = await sample_intake.receive(data["uow"], by, sample_wait, file)
    markup = None
    if outcome.sample_id and config.webapp_url:
        url = page_url(config.webapp_url, edit=outcome.sample_id)
        button = InlineKeyboardButton(text=OPEN_EDITOR, web_app=WebAppInfo(url=url))
        markup = InlineKeyboardMarkup(inline_keyboard=[[button]])
    await data["uow"].commit()  # no SQLite lock is held while Telegram answers
    await message.answer(outcome.text, reply_markup=markup)


@section("samples")
async def samples_section(ctx: Ctx, data: AdmCb) -> Rendered:
    """«Отмена» under the bot's request for a file."""
    if data.action != "cancel":
        raise Notice("Раздел не найден.")
    await sample_intake.clear_wait(ctx.uow, ctx.user_id)
    return panel(sample_intake.CANCELLED, [back()])


def register(router: Router) -> None:
    router.message.register(
        on_file, F.chat.type == "private", F.video | F.photo | F.document, waiting
    )
