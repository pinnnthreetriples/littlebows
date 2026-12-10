"""Replay one owner's received video without changing purchases or delivery state."""

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup, MessageEntity
from sqlalchemy import update

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_archive import ArchiveVideo, owned
from shop_bot.repos.video_rate import reserve
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.throttle import TOO_OFTEN
from shop_bot.services.video_note import BOUGHT, Note, note


async def send(uow: Uow, bot: Bot, user_id: int, issue_id: int) -> None:
    if not 0 < issue_id < 2**63:
        raise Notice(t("Этот товар больше недоступен."))
    # Share the paid-delivery writer lock and rate gates, including across processes.
    await uow.session.execute(update(User).where(User.id == user_id).values(id=User.id))
    source = await owned(uow.session, user_id, issue_id)
    if source is None or (not source.file_id and parse_post(source.url) is None):
        await uow.commit()  # The caller sends a denial hint over Telegram after this returns.
        raise Notice(t("Этот товар больше недоступен."))
    under = await note(uow, user_id, source.source == BOUGHT)
    now = utc_now()
    ready = await reserve(uow.session, user_id, now)
    await uow.commit()  # Never hold a SQLite writer lock while waiting for Telegram.
    if ready > now:
        raise Notice(t(TOO_OFTEN))
    try:
        await _send(bot, user_id, source, under)
    except (TelegramAPIError, TimeoutError, OSError) as error:
        raise Notice(t("Не удалось отправить сообщение. Попробуйте чуть позже.")) from error


async def _send(bot: Bot, user_id: int, source: ArchiveVideo, under: Note) -> None:
    await send_source(
        bot,
        user_id,
        file_id=source.file_id,
        media_kind=source.media_kind,
        url=source.url,
        caption=under.caption,
        caption_entities=under.entities,
        reply_markup=under.markup,
    )


async def send_source(
    bot: Bot,
    chat_id: int,
    *,
    file_id: str | None,
    media_kind: str | None,
    url: str,
    caption: str,
    caption_entities: list[MessageEntity] | None = None,
    reply_markup: InlineKeyboardMarkup | None = None,
    protect_content: bool = True,
) -> None:
    """Sends a video as media: the saved Telegram file when there is one, else a copy of the
    channel post (its own caption and buttons are dropped, they can hold invitation links)."""
    if file_id:
        method = bot.send_document if media_kind == "document" else bot.send_video
        await method(
            chat_id,
            file_id,
            caption=caption,
            caption_entities=caption_entities or None,
            reply_markup=reply_markup,
            protect_content=protect_content,
            request_timeout=30,
        )
        return
    parsed = parse_post(url)
    if parsed is None:
        raise Notice(t("Этот товар больше недоступен."))
    await bot.copy_message(
        chat_id,
        parsed[0],
        parsed[1],
        caption=caption,
        caption_entities=caption_entities or [],
        parse_mode=None,
        reply_markup=reply_markup or InlineKeyboardMarkup(inline_keyboard=[]),
        protect_content=protect_content,
        request_timeout=30,
    )
