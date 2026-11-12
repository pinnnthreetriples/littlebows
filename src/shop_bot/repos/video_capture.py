import logging

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.video_aliases import matching, normalize, remember
from shop_bot.repos.video_source_bindings import belongs_elsewhere
from shop_bot.repos.video_starter import classify_sources
from shop_bot.services.channel_posts import ChannelVideo, make_channel_post_url

logger = logging.getLogger(__name__)


async def capture(session: AsyncSession, post: ChannelVideo) -> bool:
    """Merge identical files while retaining source addresses and every user's history."""
    url = make_channel_post_url(str(post.chat_id).removeprefix("-100"), post.message_id)
    aliases = [url]
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    if post.username:
        public = f"https://t.me/{post.username.lower()}/{post.message_id}"
        if not await belongs_elsewhere(session, str(post.chat_id), public):
            aliases.append(public)
    addressed = {link.id for link in await matching(session, aliases)}
    matches = list(
        await session.scalars(
            select(VideoLink)
            .where(or_(VideoLink.id.in_(addressed), VideoLink.file_unique_id == post.unique_id))
            .order_by(VideoLink.id)
        )
    )
    if any(
        link.id in addressed and link.file_unique_id not in (None, post.unique_id)
        for link in matches
    ):
        logger.warning(
            "Channel post %s/%s replaced its media; keeping the original archive asset",
            post.chat_id,
            post.message_id,
        )
        return False
    link = matches[0] if matches else VideoLink(url=url)
    if not matches:
        session.add(link)
        await session.flush()
    await remember(session, {row.url: link.id for row in matches})
    await remember(session, {source: link.id for source in aliases}, channel_id=str(post.chat_id))
    for duplicate in matches[1:]:
        await _retire(session, duplicate, link.id)
    await session.flush()
    if normalize(link.url) in {normalize(alias) for alias in aliases}:
        link.url = url
    link.active, link.file_id = True, post.file_id
    link.file_unique_id, link.media_kind = post.unique_id, post.kind
    await session.flush()
    await classify_sources(session, aliases)
    return not matches


async def _retire(session: AsyncSession, duplicate: VideoLink, survivor_id: int) -> None:
    survivor = await session.get(VideoLink, survivor_id)
    if survivor is not None and duplicate.starter_only:
        survivor.starter_only = True
    for model in (VideoIssue, VideoDelivery, VideoAlias, VideoStarterItem, VideoStarterSlot):
        await session.execute(
            update(model).where(model.link_id == duplicate.id).values(link_id=survivor_id)
        )
    duplicate.active = False
    duplicate.url = f"retired:{duplicate.id}:{duplicate.url}"[:512]
