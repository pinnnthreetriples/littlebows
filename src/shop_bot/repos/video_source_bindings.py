"""Verified public channel names bridge legacy posts to their numeric source identity."""

from sqlalchemy import select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.premium import PremiumOffer
from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.premium_merge import conflict
from shop_bot.repos.video_aliases import matching, remember
from shop_bot.repos.video_roles import absorb
from shop_bot.repos.video_source_index import PostOwnership, SourceIndex
from shop_bot.services.channel_posts import make_channel_post_url


async def bind_channel(session: AsyncSession, channel: str, usernames: set[str]) -> None:
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    index = await SourceIndex.load(session)
    for name in sorted({"@" + value.removeprefix("@").lower() for value in usernames}):
        await _bind(session, channel, name, index)


async def _bind(
    session: AsyncSession,
    channel: str,
    name: str,
    index: SourceIndex,
) -> None:
    for number, group in index.groups.get(name, {}).items():
        sources = sorted(group)
        numeric = make_channel_post_url(channel.removeprefix("-100"), number)
        public = f"https://t.me/{name.removeprefix('@')}/{number}"
        owners = index.owners(public, index.matching(sources))
        if owners is not None and owners != {channel}:
            continue
        urls = list(dict.fromkeys([*sources, numeric, public]))
        links = index.matching(urls)
        if not links:
            continue
        if len({row.file_unique_id for row in links if row.file_unique_id}) > 1:
            await _retain_distinct(session, channel, index, urls)
            continue
        survivor = links[0]
        await remember(
            session,
            {url: survivor.id for url in urls},
            channel_id=channel,
        )
        for duplicate in links[1:]:
            old_url = duplicate.url
            if await _merge(session, survivor, duplicate):
                index.merge(survivor, duplicate, old_url)
        for url in urls:
            index.remember(url, survivor.id, channel)
        # Keep the original URL and all reserved delivery snapshots intact.
        await session.flush()


async def _retain_distinct(
    session: AsyncSession, channel: str, index: SourceIndex, urls: list[str]
) -> None:
    """Annotate source ownership without changing any existing address-to-asset binding."""
    for url, link in index.targets(urls).items():
        statement = insert(VideoAlias).values(url=url, link_id=link.id, channel_id=channel)
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[VideoAlias.url],
                set_={"channel_id": channel},
                where=VideoAlias.channel_id.is_(None) | (VideoAlias.channel_id == channel),
            )
        )
        index.remember(url, link.id, channel)
    await session.flush()


async def belongs_elsewhere(session: AsyncSession, channel: str, url: str) -> bool:
    """A reassigned username must not match or overwrite an older verified post."""
    links = await matching(session, [url])
    if not links:
        return False
    proof = PostOwnership()
    for link in links:
        proof.add(link.url, None)
    aliases = await session.execute(
        select(VideoAlias.url, VideoAlias.channel_id).where(
            VideoAlias.link_id.in_([row.id for row in links])
        )
    )
    for address, source in aliases:
        proof.add(address, source)
    owners = proof.owners(url)
    return owners is not None and owners != {channel}


async def _merge(session: AsyncSession, survivor: VideoLink, duplicate: VideoLink) -> bool:
    """Merges the duplicate into the survivor; False when two premium offers forbid it."""
    if await conflict(session, survivor.id, duplicate.id):
        return False
    await remember(session, {duplicate.url: survivor.id})
    for model in (
        VideoIssue,
        VideoDelivery,
        VideoAlias,
        VideoStarterItem,
        VideoStarterSlot,
        PremiumOffer,
    ):
        await session.execute(
            update(model).where(model.link_id == duplicate.id).values(link_id=survivor.id)
        )
    for attribute in ("file_id", "file_unique_id", "media_kind"):
        if getattr(survivor, attribute) is None:
            setattr(survivor, attribute, getattr(duplicate, attribute))
    survivor.active = survivor.active or duplicate.active
    await absorb(session, survivor, duplicate)
    duplicate.active = False
    duplicate.url = f"retired:{duplicate.id}:{duplicate.url}"[:512]
    return True
