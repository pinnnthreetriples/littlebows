"""The draft offer of a new premium video: made when its post reaches the premium channel."""

import logging

from aiogram import Bot
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import ChannelVideo, parse_post
from shop_bot.services.notify import to_admins

logger = logging.getLogger(__name__)
NAME_MAX = 64


def draft_name(video: ChannelVideo) -> str:
    """The first line of the post's caption, or the post's number."""
    for line in video.caption.splitlines():
        if line.strip():
            return line.strip()[:NAME_MAX]
    return f"Премиум-видео №{video.message_id}"


async def ensure_draft(uow: Uow, video: ChannelVideo, link_id: int) -> bool:
    """Makes the hidden draft offer of the video, once: True when it was made now, False when the
    video already has an offer (a repost or an edit of its post changes nothing, whatever the
    offer's state) or when making it failed. A failure never loses the captured video: the draft
    is written in a savepoint of its own."""
    try:
        async with uow.session.begin_nested():
            return await uow.premium.add_draft(
                link_id,
                name=draft_name(video),
                description=video.caption,
                entities=list(video.caption_entities),
                price_stars=await uow.settings.get_int("premium_default_price_stars"),
                price_cents=await uow.settings.get_int("premium_default_price_cents"),
                stock_total=max(0, await uow.settings.get_int("premium_default_stock")),
            )
    except SQLAlchemyError:
        logger.exception("The draft offer of video %s was not made", link_id)
        return False


async def backfill(uow: Uow, bot: Bot, config: Settings) -> int:
    """A draft offer for every premium video that has none: a safety net for videos that became
    premium without passing through a premium post (the number made; the admins are told)."""
    made = 0
    links = await uow.premium.links_without_offer()
    # Plain values, not rows: a rollback expires every loaded row.
    for link_id, url, file_id, unique_id in [
        (link.id, link.url, link.file_id or "", link.file_unique_id or "") for link in links
    ]:
        try:
            post = parse_post(url)
            number = post[1] if post else link_id
            stub = ChannelVideo(0, number, None, file_id, unique_id, "video")
            drafted = await ensure_draft(uow, stub, link_id)
            await uow.commit()
            made += drafted
        except Exception:  # one broken video never stops the others
            logger.exception("The draft offer of video %s was not made", link_id)
            await uow.rollback()
    if made:
        await to_admins(
            uow,
            bot,
            config,
            f"💎 Созданы черновики выпусков для премиум-видео: {made}. "
            "Задайте цену и тираж в «Видео › Премиум».",
        )
    return made
