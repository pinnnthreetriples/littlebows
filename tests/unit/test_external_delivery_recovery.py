from datetime import timedelta

from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import EditMessageText, SendMessage
from sqlalchemy import select, update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import ENABLED
from shop_bot.services import video_delivery
from shop_bot.services.games.deliver import send_prize
from shop_bot.services.lifetime import utc_now
from shop_bot.services.videos import order_screen
from tests.unit.starter_external_fakes import external, purchased
from tests.unit.starter_fakes import BUYER, setup
from tests.unit.video_delivery_fakes import FlakySession, bot_with


class LostEdit(FlakySession):
    def __init__(self):
        super().__init__()
        self.edits = 0

    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, EditMessageText):
            self.edits += 1
            await super().make_request(bot, method, timeout)
            if self.edits == 1:
                raise TelegramNetworkError(method, "Response lost after installing the link")
            raise TelegramBadRequest(method, "message is not modified")
        return await super().make_request(bot, method, timeout)


async def test_external_edit_reuses_persistent_slot_after_restart(filedb, monkeypatch):
    await setup(filedb, count=1)
    await purchased(filedb, 1)
    _, order_id, url = await external(filedb, "gift")
    clock = [utc_now() + timedelta(minutes=1)]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    transport = LostEdit()
    bot = bot_with(transport)
    async with filedb() as session:
        uow = Uow(session)
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.order_id < order_id).values(status="sent")
        )
        await uow.commit()
        await video_delivery.run(uow, bot)
        clock[0] += timedelta(seconds=2)
        await video_delivery.run(uow, bot)
        row = await session.scalar(select(VideoDelivery).where(VideoDelivery.order_id == order_id))
        assert row.status == "pending" and row.slot_message_id is not None
        slot = row.slot_message_id
    engine = make_engine(str(filedb.kw["bind"].url))
    maker = make_sessionmaker(engine)
    clock[0] += timedelta(seconds=31)
    try:
        async with maker() as session:
            uow = Uow(session)
            await video_delivery.run(uow, bot)
            row = await session.scalar(
                select(VideoDelivery).where(VideoDelivery.order_id == order_id)
            )
            assert row.status == "sent" and row.sent_message_id == slot
            assert url in (await order_screen(uow, bot, await uow.orders.get(order_id))).text
        await send_prize(bot, maker, order_id)
        edits = [call for call in transport.calls if isinstance(call, EditMessageText)]
        assert [call.message_id for call in edits] == [slot, slot]
        assert len([call for call in transport.calls if isinstance(call, SendMessage)]) == 2
    finally:
        await engine.dispose()
        await bot.session.close()


async def test_late_enqueue_uses_order_and_position_instead_of_delivery_id(sessionmaker):
    await setup(sessionmaker, count=2)
    _, first_order = await purchased(sessionmaker, 1)
    _, second_order = await purchased(sessionmaker, 1)
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await uow.orders.get(first_order)
        original = order.content
        order.content = "https://mega.nz/file/late#key\n" + original
        old = await session.scalar(
            select(VideoDelivery).where(VideoDelivery.order_id == first_order)
        )
        old.position = 1
        await uow.commit()
        assert await uow.deliveries.enqueue(order)
        await uow.commit()
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        assert rows[-1].order_id == first_order and rows[-1].position == 0
        now = utc_now() + timedelta(minutes=1)
        assert await uow.deliveries.ids(now) == [rows[-1].id]
        assert not await uow.deliveries.claim(rows[0].id, now, "cannot-skip-position")
        assert not await uow.deliveries.claim(rows[1].id, now, "cannot-skip-order")
        assert rows[1].order_id == second_order


async def test_empty_starter_plan_keeps_ordinary_external_screen_behavior(sessionmaker):
    await setup(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
    _, order_id = await purchased(sessionmaker, 1)
    async with sessionmaker() as session:
        uow = Uow(session)
        session.add(VideoStarterPlan(user_id=BUYER, target_count=0, next_position=0))
        await uow.commit()
        assert (await session.get(VideoStarterPlan, BUYER)).target_count == 0
        assert await uow.deliveries.summary() == {}
        transport = FlakySession()
        bot = bot_with(transport)
        order = await uow.orders.get(order_id)
        assert order.content in (await order_screen(uow, bot, order)).text
        assert transport.calls == []
        await bot.session.close()
