"""The draft offer of a new premium video: made when its post reaches the premium channel."""

import logging

from sqlalchemy.exc import SQLAlchemyError

from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import ChannelVideo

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
