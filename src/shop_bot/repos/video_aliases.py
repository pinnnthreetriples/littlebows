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


async def remember(session: AsyncSession, aliases: dict[str, int]) -> None:
    """Record addresses before their archive rows are renamed or merged."""
    rows = [{"url": normalize(url), "link_id": link_id} for url, link_id in aliases.items()]
    if rows:
        statement = insert(VideoAlias)
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[VideoAlias.url], set_={"link_id": statement.excluded.link_id}
            ),
            rows,
        )


def from_channel(channel: str):
    prefix = f"https://t.me/c/{channel.removeprefix('-100')}/%"
    aliases = select(VideoAlias.link_id).where(VideoAlias.url.like(prefix))
    return VideoLink.url.like(prefix) | VideoLink.id.in_(aliases)
