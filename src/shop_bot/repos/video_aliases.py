from sqlalchemy import func, or_, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.videos import VideoAlias, VideoLink
from shop_bot.services.channel_posts import make_channel_post_url, parse_post


def normalize(url: str) -> str:
    """Normalize post spellings without folding case in external file URLs."""
    parsed = parse_post(url)
    if parsed is None:
        return url
    chat, message = parsed
    if isinstance(chat, int):
        return make_channel_post_url(str(chat).removeprefix("-100"), message)
    return f"https://t.me/{chat.removeprefix('@').lower()}/{message}"


async def matching(session: AsyncSession, urls: list[str]) -> list[VideoLink]:
    """All matching assets, including duplicate spellings in older databases."""
    keys = list(dict.fromkeys(normalize(url) for url in urls))
    aliases = select(VideoAlias.link_id).where(VideoAlias.url.in_(keys))
    posts = [key for key in keys if parse_post(key)]
    variants = [
        key.replace("https://", scheme) for key in posts for scheme in ("https://", "http://")
    ]
    return list(
        await session.scalars(
            select(VideoLink)
            .where(
                or_(
                    VideoLink.id.in_(aliases),
                    VideoLink.url.in_(keys),
                    func.lower(func.rtrim(VideoLink.url, "/")).in_(variants),
                )
            )
            .order_by(VideoLink.id)
        )
    )


async def targets(session: AsyncSession, urls: list[str]) -> dict[str, VideoLink]:
    """Resolve retained aliases and legacy archive rows; keys are normalized URLs."""
    keys = list(dict.fromkeys(normalize(url) for url in urls))
    aliases = dict(
        (
            await session.execute(
                select(VideoAlias.url, VideoAlias.link_id).where(VideoAlias.url.in_(keys))
            )
        ).all()
    )
    links = await matching(session, urls)
    by_id = {link.id: link for link in links}
    result = {key: by_id[value] for key, value in aliases.items() if value in by_id}
    for link in links:
        key = normalize(link.url)
        if key in keys:
            result.setdefault(key, link)
    return result


async def remember(
    session: AsyncSession, aliases: dict[str, int], *, channel_id: str | None = None
) -> None:
    """Record addresses before their archive rows are renamed or merged."""
    rows = [{"url": normalize(url), "link_id": link_id} for url, link_id in aliases.items()]
    if channel_id is not None:
        rows = [row | {"channel_id": channel_id} for row in rows]
    if rows:
        statement = insert(VideoAlias)
        values = {"link_id": statement.excluded.link_id}
        if channel_id is not None:
            values["channel_id"] = func.coalesce(
                VideoAlias.channel_id, statement.excluded.channel_id
            )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[VideoAlias.url],
                set_=values,
                where=(VideoAlias.channel_id.is_(None) | (VideoAlias.channel_id == channel_id))
                if channel_id is not None
                else None,
            ),
            rows,
        )


def from_channel(channel: str):
    prefix = f"https://t.me/c/{channel.removeprefix('-100')}/%"

    def normalized(column):
        return func.replace(func.lower(func.rtrim(func.trim(column), "/")), "http://", "https://")

    source = channel if channel.startswith("-100") else f"-100{channel}"
    aliases = select(VideoAlias.link_id).where(
        normalized(VideoAlias.url).like(prefix) | (VideoAlias.channel_id == source)
    )
    addresses = select(VideoAlias.url).where(VideoAlias.link_id.in_(aliases))
    return (
        normalized(VideoLink.url).like(prefix)
        | VideoLink.id.in_(aliases)
        | normalized(VideoLink.url).in_(addresses)
    )
