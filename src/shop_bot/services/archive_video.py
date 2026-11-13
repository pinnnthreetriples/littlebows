"""Replay one owner's received video without changing purchases or delivery state."""

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup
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


async def send(uow: Uow, bot: Bot, user_id: int, issue_id: int) -> None:
    if not 0 < issue_id < 2**63:
        raise Notice(t("Этот товар больше недоступен."))
    # Share the paid-delivery writer lock and rate gates, including across processes.
    await uow.session.execute(update(User).where(User.id == user_id).values(id=User.id))
    source = await owned(uow.session, user_id, issue_id)
    if source is None or (not source.file_id and parse_post(source.url) is None):
        await uow.commit()  # The caller sends a denial hint over Telegram after this returns.
        raise Notice(t("Этот товар больше недоступен."))
    now = utc_now()
    ready = await reserve(uow.session, user_id, now)
    await uow.commit()  # Never hold a SQLite writer lock while waiting for Telegram.
    if ready > now:
        raise Notice(t(TOO_OFTEN))
    try:
        await _send(bot, user_id, source)
    except (TelegramAPIError, TimeoutError, OSError) as error:
        raise Notice(t("Не удалось отправить сообщение. Попробуйте чуть позже.")) from error


async def _send(bot: Bot, user_id: int, source: ArchiveVideo) -> None:
    if source.file_id:
        method = bot.send_document if source.media_kind == "document" else bot.send_video
        await method(
            user_id,
            source.file_id,
            caption=t("🎬 Ваше видео"),
            protect_content=True,
            request_timeout=30,
        )
        return
    parsed = parse_post(source.url)
    if parsed is None:
        raise Notice(t("Этот товар больше недоступен."))
    # Channel captions and keyboards can contain archive/invitation links: copy media only.
    await bot.copy_message(
        user_id,
        parsed[0],
        parsed[1],
        caption=t("🎬 Ваше видео"),
        caption_entities=[],
        parse_mode=None,
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[]),
        protect_content=True,
        request_timeout=30,
    )
