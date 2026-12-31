from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import ChannelVideo
from shop_bot.services.fulfil import deliver
from shop_bot.services.lifetime import utc_now
from tests.video_stock import ready

CHANNEL_ID = -1005555555555
STARTER = [f"https://t.me/c/5555555555/{n}" for n in (3, 1, 5, 2, 6, 4)]
ORDINARY = [f"https://mega.nz/file/ordinary{n}#key" for n in range(8)]
BUYER = 1001


async def setup(maker, count=5, ordinary=8, *, previews=True):
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL, str(CHANNEL_ID))
        await uow.settings.set(COUNT, str(count))
        await uow.settings.set(ENABLED, "1")
        for n in range(1, max(6, count) + 1):
            await uow.videos.capture(
                ChannelVideo(CHANNEL_ID, n, None, f"file{n}", f"unique{n}", "video")
            )
        await uow.video_starter.set_sequence(
            await uow.video_starter.resolve(
                STARTER + [f"https://t.me/c/5555555555/{n}" for n in range(7, count + 1)]
            )
        )
        await uow.videos.add_links(ORDINARY[:ordinary])
        if previews:
            await ready(uow)
        await uow.commit()


async def paid(maker, user_id=BUYER, count=1):
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(user_id, None, "Buyer", None)
        invoice = Invoice(
            user_id=user_id,
            kind="video",
            item=count,
            method="stars",
            status="paid",
            cents=count * 100,
            stars=count * 80,
            expires_at=utc_now(),
        )
        await uow.invoices.add(invoice)
        await uow.commit()
        return invoice.id


async def buy(maker, user_id=BUYER, count=1):
    invoice_id = await paid(maker, user_id, count)
    async with maker() as session:
        uow = Uow(session)
        result = await deliver(uow, invoice_id)
        assert result is not None
        order = await uow.orders.get(result.order_id)
        return order.content.splitlines()
