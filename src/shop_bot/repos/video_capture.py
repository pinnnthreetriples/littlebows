import logging

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.services.channel_posts import ChannelVideo, make_channel_post_url

logger = logging.getLogger(__name__)


async def capture(session: AsyncSession, post: ChannelVideo) -> bool:
    """Merge URL aliases and identical files while retaining every user's issued history."""
    url = make_channel_post_url(str(post.chat_id).removeprefix("-100"), post.message_id)
    aliases = [
        f"{scheme}://t.me/c/{str(post.chat_id).removeprefix('-100')}/{post.message_id}{end}"
        for scheme in ("http", "https")
        for end in ("", "/")
    ]
    if post.username:
        aliases.extend(
            f"{scheme}://t.me/{post.username}/{post.message_id}{end}"
            for scheme in ("http", "https")
            for end in ("", "/")
        )
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    matches = list(
        await session.scalars(
            select(VideoLink)
            .where(
                or_(
                    func.lower(VideoLink.url).in_([alias.lower() for alias in aliases]),
                    VideoLink.file_unique_id == post.unique_id,
                )
            )
            .order_by(VideoLink.id)
        )
    )
    if _changed_media(matches, aliases, post.unique_id):
        logger.warning(
            "Channel post %s/%s replaced its media; keeping the original archive asset",
            post.chat_id,
            post.message_id,
        )
        return False
    added = not matches
    link = matches[0] if matches else VideoLink(url=url)
    if added:
        session.add(link)
        await session.flush()
    for duplicate in matches[1:]:
        await _retire(session, duplicate, link.id)
    if matches and any(
        item.url.lower() in {alias.lower() for alias in aliases} for item in matches
    ):
        await session.flush()
        link.url = url
    link.active, link.file_id = True, post.file_id
    link.file_unique_id, link.media_kind = post.unique_id, post.kind
    await session.flush()
    return added


async def _retire(session: AsyncSession, duplicate: VideoLink, survivor_id: int) -> None:
    for model in (VideoIssue, VideoDelivery):
        await session.execute(
            update(model).where(model.link_id == duplicate.id).values(link_id=survivor_id)
        )
    duplicate.active = False
    duplicate.url = f"retired:{duplicate.id}:{duplicate.url}"[:512]


def _changed_media(matches: list[VideoLink], aliases: list[str], unique_id: str) -> bool:
    known_urls = {alias.lower() for alias in aliases}
    return any(
        link.url.lower() in known_urls
        and link.file_unique_id is not None
        and link.file_unique_id != unique_id
        for link in matches
    )
