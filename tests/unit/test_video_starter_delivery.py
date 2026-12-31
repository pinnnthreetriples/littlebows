from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import select, update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery, video_dispatch
from shop_bot.services.lifetime import utc_now
from tests.unit.starter_fakes import BUYER, STARTER, buy, setup
from tests.unit.video_delivery_fakes import FlakySession, bot_with

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


async def test_pending_predecessor_blocks_later_slots_even_after_new_purchase(sessionmaker):
    await setup(sessionmaker)
    await buy(sessionmaker, count=2)
    await buy(sessionmaker, count=2)
    now = utc_now() + timedelta(minutes=1)
    async with sessionmaker() as session:
        uow = Uow(session)
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        assert [row.url for row in rows] == STARTER[:4]
        assert await uow.deliveries.ids(now) == [rows[0].id]
        assert not await uow.deliveries.claim(rows[1].id, now, uuid4().hex)
        await uow.commit()
        assert await uow.deliveries.claim(rows[0].id, now, uuid4().hex)
        await uow.commit()
        assert await uow.deliveries.ids(now) == []
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.id == rows[0].id).values(status="uncertain")
        )
        await uow.commit()
        # A video that waits for a person holds nothing: the rest of the order goes on.
        assert await uow.deliveries.ids(now) == [rows[1].id]
        await session.execute(
            update(VideoDelivery).where(VideoDelivery.id == rows[0].id).values(status="sent")
        )
        await uow.commit()
        assert await uow.deliveries.ids(now) == [rows[1].id]


async def test_workers_deliver_manual_sequence_in_order_and_do_not_block_other_customers(
    filedb, monkeypatch
):
    await setup(filedb)
    await buy(filedb, count=3)
    await buy(filedb, user_id=2002, count=1)
    session = FlakySession()
    clock = [utc_now() + timedelta(minutes=1)]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    monkeypatch.setattr(video_dispatch, "utc_now", lambda: clock[0])
    bot = bot_with(session)
    for _ in range(30):
        await video_dispatch.dispatch(bot, filedb, workers=8)
        clock[0] += timedelta(seconds=2)
    sent = [method for method in session.attempted if method.chat_id == BUYER]
    assert [method.media.media for method in sent] == ["file3", "file1", "file5"]
    assert len([method for method in session.attempted if method.chat_id == 2002]) == 1
    async with filedb() as db:
        assert (await Uow(db).deliveries.summary()) == {"sent": 4}


async def test_refunded_pending_purchase_keeps_the_plan_and_unblocks_the_next_order(sessionmaker):
    await setup(sessionmaker)
    await buy(sessionmaker, count=2)
    await buy(sessionmaker)
    now = utc_now() + timedelta(minutes=1)
    async with sessionmaker() as session:
        uow = Uow(session)
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        await uow.deliveries.cancel(rows[0].order_id)
        await uow.commit()
        assert await uow.deliveries.ids(now) == [rows[2].id]
        remaining, position = await uow.video_starter.candidate(BUYER)
        assert position == 3
        assert [v.url for v in remaining] == STARTER[3:5]
