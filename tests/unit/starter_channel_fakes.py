from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from tests.unit.starter_fakes import setup
from tests.video_stock import ready

MAIN = "-1001111111111"
START = "-1005555555555"
MAIN_URLS = [f"https://t.me/c/1111111111/{n}" for n in range(1, 9)]


async def channels(maker):
    await setup(maker, ordinary=0)
    async with maker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure(CHANNEL_KEY, MAIN)
        for n in range(1, 9):
            await uow.videos.capture(
                ChannelVideo(int(MAIN), n, None, f"main{n}", f"main-unique{n}", "video")
            )
        await ready(uow)
        await uow.commit()
