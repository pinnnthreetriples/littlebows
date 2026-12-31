import logging
from dataclasses import dataclass

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.premium_merge import conflict
from shop_bot.repos.video_aliases import matching, normalize, remember
from shop_bot.repos.video_channel_sources import classify_sources
from shop_bot.repos.video_roles import PREMIUM, absorb, role_of, strongest
from shop_bot.repos.video_source_bindings import belongs_elsewhere
from shop_bot.services.channel_posts import ChannelVideo, make_channel_post_url

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class CaptureResult:
    """What a channel post did to the archive.

    `created`: a new video. `skipped`: the post replaced the media of a known post and was
    ignored. `promoted`: a file that was in the ordinary archive became premium. `blocked`: the
    channel asked for premium but a beginners' plan holds the file, so its role did not change.
    `conflict`: a copy of the file that has its own premium offer was not merged into this one."""

    link_id: int | None
    created: bool
    role: str
    skipped: bool = False
    promoted: bool = False
    blocked: bool = False
    conflict: bool = False


async def capture(session: AsyncSession, post: ChannelVideo) -> bool:
    """True when the post added a new video; see `capture_post`."""
    return (await capture_post(session, post)).created


async def capture_post(session: AsyncSession, post: ChannelVideo) -> CaptureResult:
    """Merge identical files while retaining source addresses and every user's history."""
    url = make_channel_post_url(str(post.chat_id).removeprefix("-100"), post.message_id)
    aliases = [url]
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    if post.username:
        public = f"https://t.me/{post.username.lower()}/{post.message_id}"
        if not await belongs_elsewhere(session, str(post.chat_id), public):
            aliases.append(public)
    matches, replaced = await _known(session, post, aliases)
    if replaced:
        logger.warning(
            "Channel post %s/%s replaced its media; keeping the original archive asset",
            post.chat_id,
            post.message_id,
        )
        return CaptureResult(matches[0].id, False, role_of(matches[0]), skipped=True)
    holders = [link for link in matches if link.file_unique_id == post.unique_id]
    before = strongest(holders or matches)
    link = matches[0] if matches else VideoLink(url=url)
    if not matches:
        session.add(link)
        await session.flush()
    await remember(session, {row.url: link.id for row in matches})
    await remember(session, {source: link.id for source in aliases}, channel_id=str(post.chat_id))
    kept_apart = [d for d in matches[1:] if not await _retire(session, d, link.id)]
    await session.flush()
    if normalize(link.url) in {normalize(alias) for alias in aliases}:
        link.url = url
    if matches and link.file_id != post.file_id:
        await _retry_preview(session, link.id)
    link.active, link.file_id = True, post.file_id
    link.file_unique_id, link.media_kind = post.unique_id, post.kind
    await session.flush()
    outcome = await classify_sources(session, aliases)
    await session.refresh(link)
    return CaptureResult(
        link.id,
        not matches,
        role_of(link),
        promoted=bool(matches) and before != PREMIUM and role_of(link) == PREMIUM,
        blocked=link.id in outcome.blocked,
        conflict=bool(kept_apart),
    )


async def _retry_preview(session: AsyncSession, link_id: int) -> None:
    # A previously inaccessible post now has a usable Telegram source.
    await session.execute(
        update(VideoPeek)
        .where(
            VideoPeek.link_id == link_id,
            VideoPeek.manual.is_(False),
            VideoPeek.state.in_(("none", "failed")),
        )
        .values(file_id=None, attempts=0, state="failed", next_at=func.now())
    )


async def _known(
    session: AsyncSession, post: ChannelVideo, aliases: list[str]
) -> tuple[list[VideoLink], bool]:
    """The videos that already hold this post or this file, and whether the post replaced the
    media of a post the archive knows."""
    addressed = {link.id for link in await matching(session, aliases)}
    matches = list(
        await session.scalars(
            select(VideoLink)
            .where(or_(VideoLink.id.in_(addressed), VideoLink.file_unique_id == post.unique_id))
            .order_by(VideoLink.id)
        )
    )
    replaced = any(
        link.id in addressed and link.file_unique_id not in (None, post.unique_id)
        for link in matches
    )
    return matches, replaced


async def _retire(session: AsyncSession, duplicate: VideoLink, survivor_id: int) -> bool:
    """Merges the duplicate into the survivor; False when two offers forbid it."""
    if await conflict(session, survivor_id, duplicate.id):
        logger.warning(
            "Videos %s and %s both have a premium offer: not merged", survivor_id, duplicate.id
        )
        return False
    survivor = await session.get(VideoLink, survivor_id)
    for model in (
        VideoIssue,
        VideoDelivery,
        VideoAlias,
        VideoStarterItem,
        VideoStarterSlot,
        PremiumOffer,
    ):
        await session.execute(
            update(model).where(model.link_id == duplicate.id).values(link_id=survivor_id)
        )
    if survivor is not None:
        await absorb(session, survivor, duplicate)
    duplicate.active = False
    duplicate.url = f"retired:{duplicate.id}:{duplicate.url}"[:512]
    return True
