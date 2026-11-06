from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.videos import buy_videos

LINK = "https://mega.nz/file/video1#key"


async def buy_video(maker: async_sessionmaker, user_id: int, balance: int = 1000) -> int:
    """Gives the user `balance` cents and buys one $1 video of a one-video archive.
    Returns the order id; the video's link is LINK."""
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.add_links([LINK])
        if await uow.users.get(user_id) is None:
            await uow.users.touch(user_id, None, "Тест", None)
        await uow.users.add_balance(user_id, balance, kind="other", note="test funds")
        order = await buy_videos(uow, user_id, 1, 100)
        return order.id
