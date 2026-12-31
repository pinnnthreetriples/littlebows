from datetime import timedelta

import pytest
from aiogram.methods import EditMessageMedia, SendDocument, SendMessage
from sqlalchemy import select, update

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery
from shop_bot.services.fulfil import announce
from shop_bot.services.games import reveal
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_delivery import DeliveryPending
from shop_bot.services.videos import order_screen
from tests.unit.starter_external_fakes import external, purchased
from tests.unit.starter_fakes import BUYER, setup
from tests.unit.starter_game_fakes import reset_locks
from tests.unit.video_delivery_fakes import FlakySession, bot_with


@pytest.fixture(autouse=True)
def locks(monkeypatch, fixed_starter_draw):
    reset_locks(monkeypatch)


def reveals(transport, url):
    return [call for call in transport.calls if url in (getattr(call, "text", None) or "")]


@pytest.mark.parametrize("source", ["purchase", "game", "gift"])
@pytest.mark.parametrize("status", ["pending", "uncertain"])
async def test_external_access_waits_across_archive_announce_gift_and_restart(
    filedb, monkeypatch, source, status
):
    await setup(filedb, count=2)
    _, starter_id = await purchased(filedb, 2)
    invoice_id, order_id, url = await external(filedb, source)
    async with filedb() as session:
        uow = Uow(session)
        first = await session.scalar(select(VideoDelivery).order_by(VideoDelivery.id))
        first.status = status
        first_id = first.id
        await uow.commit()
    transport = FlakySession()
    bot = bot_with(transport)
    async with filedb() as session:
        uow = Uow(session)
        order = await uow.orders.get(order_id)
        with pytest.raises(DeliveryPending):
            await order_screen(uow, bot, order)
        if invoice_id is not None:
            await announce(uow, bot, invoice_id)
            assert (await uow.invoices.get(invoice_id)).notified_at is None
    await send_prize(bot, filedb, order_id)
    assert not reveals(transport, url)
    assert not any(isinstance(call, SendDocument) for call in transport.calls)

    # A fresh engine/sessionmaker has no remembered prize task or previous Uow.
    old_engine = filedb.kw["bind"]
    engine = make_engine(str(old_engine.url))
    maker = make_sessionmaker(engine)
    clock = [utc_now() + timedelta(minutes=1)]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    try:
        async with maker() as session:
            uow = Uow(session)
            await video_delivery.run(uow, bot)
            assert not reveals(transport, url)
            if status == "uncertain":
                assert await uow.deliveries.resolve(first_id, "pending", clock[0])
                await uow.commit()
        for _ in range(12):
            async with maker() as session:
                await video_delivery.run(Uow(session), bot)
            clock[0] += timedelta(seconds=2)
        async with maker() as session:
            uow = Uow(session)
            assert (await uow.orders.get(starter_id)).status == "delivered"
            assert (await uow.orders.get(order_id)).status == "delivered"
            assert await uow.deliveries.summary() == {"sent": 3}
            screen = await order_screen(uow, bot, await uow.orders.get(order_id))
            assert url in screen.text
        sent = [call for call in transport.calls if isinstance(call, EditMessageMedia)]
        assert [call.media.media for call in sent] == ["file3", "file1"]
        assert len(reveals(transport, url)) == 1
        assert transport.calls.index(sent[-1]) < transport.calls.index(reveals(transport, url)[0])
    finally:
        await engine.dispose()
        await bot.session.close()


async def test_external_game_deadline_blocks_later_purchase_until_reveal(sessionmaker, monkeypatch):
    await setup(sessionmaker, count=1)
    await purchased(sessionmaker, 1)
    _, game_order, game_url = await external(sessionmaker, "game")
    _, purchase_order, purchase_url = await external(sessionmaker, "purchase")
    transport = FlakySession()
    bot = bot_with(transport)
    async with sessionmaker() as session:
        uow = Uow(session)
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.order_id < game_order).values(status="sent")
        )
        await uow.commit()
        await send_prize(bot, sessionmaker, game_order)
        await video_delivery.run(uow, bot)
        assert not reveals(transport, game_url)
        assert not reveals(transport, purchase_url)
        with pytest.raises(DeliveryPending):
            await order_screen(uow, bot, await uow.orders.get(purchase_order))
        await reveal.release(uow, BUYER, game_order)
        await video_delivery.run(uow, bot)
    monkeypatch.setattr(video_delivery, "utc_now", lambda: utc_now() + timedelta(seconds=2))
    async with sessionmaker() as session:
        await video_delivery.run(Uow(session), bot)
    assert reveals(transport, game_url)
    assert not reveals(transport, purchase_url)
    monkeypatch.setattr(video_delivery, "utc_now", lambda: utc_now() + timedelta(seconds=4))
    async with sessionmaker() as session:
        await video_delivery.run(Uow(session), bot)
    monkeypatch.setattr(video_delivery, "utc_now", lambda: utc_now() + timedelta(seconds=6))
    async with sessionmaker() as session:
        await video_delivery.run(Uow(session), bot)
    assert reveals(transport, purchase_url)
    await bot.session.close()


async def test_external_file_cannot_bypass_barrier_and_is_recovered(sessionmaker, monkeypatch):
    await setup(sessionmaker, count=1)
    await purchased(sessionmaker, 1)
    url = "https://mega.nz/file/" + "x" * 5000
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await uow.orders.add(
            Order(
                user_id=BUYER,
                product_name="Videos",
                price_cents=0,
                total_cents=0,
                source="gift",
                content=url,
            )
        )
        order_id = order.id
        await uow.deliveries.enqueue(order)
        await uow.commit()
    transport = FlakySession()
    bot = bot_with(transport)
    async with sessionmaker() as session:
        uow = Uow(session)
        with pytest.raises(DeliveryPending):
            await order_screen(uow, bot, await uow.orders.get(order_id))
        assert not any(isinstance(call, SendDocument) for call in transport.calls)
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.order_id < order_id).values(status="sent")
        )
        await uow.commit()
        await video_delivery.run(uow, bot)
    documents = [call for call in transport.calls if isinstance(call, SendDocument)]
    assert len(documents) == 1 and documents[0].document.data.decode() == url
    assert not any(isinstance(call, SendMessage) and url in call.text for call in transport.calls)
    await bot.session.close()
