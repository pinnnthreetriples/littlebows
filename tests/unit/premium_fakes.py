from sqlalchemy import select

from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL, ChannelVideo
from tests.video_stock import ready

MAIN = "-1001111111111"
START = "-1005555555555"
PREMIUM = "-1003333333333"
BUYER = 4004


def url(channel: str, number: int) -> str:
    return f"https://t.me/c/{channel.removeprefix('-100')}/{number}"


def post(channel: str, number: int, unique: str | None = None, **extra) -> ChannelVideo:
    unique = unique or f"unique-{channel}-{number}"
    return ChannelVideo(int(channel), number, None, f"file-{unique}", unique, "video", **extra)


async def three_channels(maker, *, starter_count: int = 1) -> None:
    """One video of each role (main 1, starter 1, premium 1) with the offer on and ordered."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(CHANNEL, START)
        await uow.settings.set(PREMIUM_CHANNEL, PREMIUM)
        await uow.settings.set(COUNT, str(starter_count))
        await uow.settings.set(ENABLED, "1")
        for channel in (MAIN, START, PREMIUM):
            await uow.videos.capture(post(channel, 1))
        await uow.video_starter.set_sequence(await uow.video_starter.resolve([url(START, 1)]))
        await ready(uow)
        await uow.commit()


async def link_of(maker, address: str) -> VideoLink:
    async with maker() as session:
        found = await Uow(session).video_starter.resolve([address])
        assert found, address
        return found[0]


async def roles(maker) -> dict[str, tuple[str, bool]]:
    """address -> (role, mirror) of every active link."""
    async with maker() as session:
        rows = await session.scalars(select(VideoLink).where(VideoLink.active.is_(True)))
        return {link.url: (link.channel_role, link.starter_only) for link in rows}
