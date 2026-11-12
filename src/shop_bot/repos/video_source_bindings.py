"""Verified public channel names bridge legacy posts to their numeric source identity."""

from sqlalchemy import select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.repos.video_aliases import matching, normalize, remember, targets
from shop_bot.services.channel_posts import make_channel_post_url, parse_post


async def bind_channel(session: AsyncSession, channel: str, username: str) -> None:
    name = username.removeprefix("@").lower()
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    addresses = await _addresses(session)
    await _bind(session, channel, name, addresses)


async def _addresses(
    session: AsyncSession, link_ids: set[int] | None = None
) -> list[tuple[int, str, str | None]]:
    links = select(VideoLink.id, VideoLink.url)
    aliases = select(VideoAlias).execution_options(populate_existing=True)
    if link_ids is not None:
        links = links.where(VideoLink.id.in_(link_ids))
        aliases = aliases.where(VideoAlias.link_id.in_(link_ids))
    result = [(link_id, url, None) for link_id, url in await session.execute(links)]
    return result + [
        (row.link_id, row.url, row.channel_id) for row in await session.scalars(aliases)
    ]


def _owners(
    url: str, link_ids: set[int], addresses: list[tuple[int, str, str | None]]
) -> set[str] | None:
    """Prefer the exact address; shared files' other post numbers prove no ownership."""
    post = parse_post(url)
    verified, numbered, anchored = set(), set(), False
    for link_id, address, source in addresses:
        if link_id not in link_ids:
            continue
        parsed = parse_post(address)
        if source and normalize(address) == normalize(url):
            verified.add(source)
        numeric = parsed is not None and isinstance(parsed[0], int)
        anchored = anchored or bool(source or numeric)
        if numeric and parsed is not None and post is not None and parsed[1] == post[1]:
            numbered.add(str(parsed[0]))
    if verified or numbered:
        return verified or numbered
    return set() if anchored else None


async def _bind(
    session: AsyncSession,
    channel: str,
    name: str,
    addresses: list[tuple[int, str, str | None]],
) -> None:
    groups: dict[int, list[str]] = {}
    for _, url, _ in addresses:
        parsed = parse_post(url)
        if parsed and isinstance(parsed[0], str) and parsed[0].lower() == "@" + name:
            groups.setdefault(parsed[1], []).append(url)
    for number, sources in groups.items():
        numeric = make_channel_post_url(channel.removeprefix("-100"), number)
        public = f"https://t.me/{name}/{number}"
        addressed = {row.id for row in await matching(session, sources)}
        owners = _owners(public, addressed, addresses)
        if owners is not None and owners != {channel}:
            continue
        links = await matching(session, [*sources, numeric, public])
        if not links:
            continue
        if len({row.file_unique_id for row in links if row.file_unique_id}) > 1:
            await _retain_distinct(session, channel, [*sources, numeric, public])
            continue
        survivor = links[0]
        await remember(
            session,
            {url: survivor.id for url in [*sources, numeric, public]},
            channel_id=channel,
        )
        for duplicate in links[1:]:
            await _merge(session, survivor, duplicate)
        # Keep the original URL and all reserved delivery snapshots intact.
        await session.flush()


async def _retain_distinct(session: AsyncSession, channel: str, urls: list[str]) -> None:
    """Annotate source ownership without changing any existing address-to-asset binding."""
    for url, link in (await targets(session, urls)).items():
        statement = insert(VideoAlias).values(url=url, link_id=link.id, channel_id=channel)
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[VideoAlias.url],
                set_={"channel_id": channel},
                where=VideoAlias.channel_id.is_(None) | (VideoAlias.channel_id == channel),
            )
        )
    await session.flush()


async def belongs_elsewhere(session: AsyncSession, channel: str, url: str) -> bool:
    """A reassigned username must not match or overwrite an older verified post."""
    link_ids = {row.id for row in await matching(session, [url])}
    owners = _owners(url, link_ids, await _addresses(session, link_ids))
    return owners is not None and owners != {channel}


async def _merge(session: AsyncSession, survivor: VideoLink, duplicate: VideoLink) -> None:
    await remember(session, {duplicate.url: survivor.id})
    for model in (VideoIssue, VideoDelivery, VideoAlias, VideoStarterItem, VideoStarterSlot):
        await session.execute(
            update(model).where(model.link_id == duplicate.id).values(link_id=survivor.id)
        )
    for attribute in ("file_id", "file_unique_id", "media_kind"):
        if getattr(survivor, attribute) is None:
            setattr(survivor, attribute, getattr(duplicate, attribute))
    survivor.active = survivor.active or duplicate.active
    survivor.starter_only = survivor.starter_only or duplicate.starter_only
    duplicate.active = False
    duplicate.url = f"retired:{duplicate.id}:{duplicate.url}"[:512]
