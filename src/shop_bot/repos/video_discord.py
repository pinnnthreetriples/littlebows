"""Archive videos that live in the Discord archive channel."""

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import ColumnElement

from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoDiscordSource, VideoLink
from shop_bot.services.discord_archive import DiscordVideo, jump_url
from shop_bot.services.identity import Platform


def deliverable(platform: Platform) -> ColumnElement[bool]:
    """Links a buyer of this messenger can be sold: Discord buyers get the ones with a Discord
    source, Telegram buyers every other."""
    has = (
        select(VideoDiscordSource.link_id)
        .where(VideoDiscordSource.link_id == VideoLink.id)
        .exists()
    )
    return has if platform == "dc" else ~has


async def capture(session: AsyncSession, video: DiscordVideo) -> bool:
    """Puts the video of an archive message on sale; False when the message is already there."""
    url = jump_url(video.guild_id, video.channel_id, video.message_id)
    # Share the SQLite writer lock with the other archive edits (see VideoRepo.add_links).
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    if await session.scalar(select(VideoLink.id).where(VideoLink.url == url)) is not None:
        return False
    link = VideoLink(url=url)
    session.add(link)
    await session.flush()
    session.add(
        VideoDiscordSource(
            link_id=link.id,
            guild_id=video.guild_id,
            channel_id=video.channel_id,
            message_id=video.message_id,
            attachment_filename=video.filename[:256],
            size=video.size,
        )
    )
    await session.flush()
    return True


async def retire(session: AsyncSession, channel_id: int, message_ids: list[int]) -> int:
    """The messages were deleted: their videos leave the sale (the ones already bought stay in
    their owners' history). Returns how many were on sale."""
    await session.execute(update(User).where(User.id == 0).values(id=User.id))
    ids = select(VideoDiscordSource.link_id).where(
        VideoDiscordSource.channel_id == channel_id,
        VideoDiscordSource.message_id.in_(message_ids),
    )
    result = await session.execute(
        update(VideoLink)
        .where(VideoLink.id.in_(ids), VideoLink.active.is_(True))
        .values(active=False)
    )
    return int(getattr(result, "rowcount", 0) or 0)
