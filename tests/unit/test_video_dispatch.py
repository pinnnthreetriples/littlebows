from datetime import timedelta

import pytest
from sqlalchemy import func, select, update

from shop_bot.db import session as db_session
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery, video_dispatch
from shop_bot.services.lifetime import utc_now
from tests.unit.video_delivery_fakes import FlakySession, bot_with
from tests.write_turns import queued_writers

IN_SQLITE = 100  # customers served while the workers wait for each other in SQLite, as in the bot


@pytest.fixture
def writers(monkeypatch):
    """The connections of `filedb`, asked for before it: eight workers write at once."""
    connection = queued_writers()
    monkeypatch.setattr(db_session, "_Connection", connection)
    return connection


async def test_thousand_customers_are_drained_without_loss_or_duplicate(
    writers, filedb, monkeypatch, caplog
):
    start = utc_now()
    clock = [start]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    monkeypatch.setattr(video_dispatch, "utc_now", lambda: clock[0])
    async with filedb() as db:
        db.add_all(User(id=n) for n in range(1, 1001))
        await db.flush()
        db.add_all(
            Order(
                id=n,
                user_id=n,
                product_name="Video",
                price_cents=100,
                total_cents=100,
                status="delivering",
                source="video",
                content="https://t.me/c/1234567890/1",
            )
            for n in range(1, 1001)
        )
        await db.flush()
        db.add_all(
            VideoDelivery(
                order_id=n,
                position=0,
                url="https://t.me/c/1234567890/1",
                next_attempt_at=start,
                file_id="cached-file",
                media_kind="video",
                slot_message_id=n + 10000,
            )
            for n in range(1, 1001)
        )
        await db.commit()
    session = FlakySession()
    bot = bot_with(session)
    for tick in range(1200):
        writers.queued = tick >= IN_SQLITE
        clock[0] = start + timedelta(seconds=tick * 0.05)
        before = len(session.attempted)
        await video_dispatch.dispatch(bot, filedb, workers=8)
        assert len(session.attempted) - before <= 1
        if len(session.attempted) == 1000:
            break
    assert not caplog.records  # no worker gave up waiting for its turn to write
    assert len(session.attempted) == 1000
    assert {method.chat_id for method in session.attempted} == set(range(1, 1001))
    async with filedb() as db:
        sent = await db.scalar(
            select(func.count())
            .select_from(VideoDelivery)
            .where(
                VideoDelivery.status == "sent",
            )
        )
        assert sent == 1000
        assert await Uow(db).deliveries.ids(clock[0]) == []


async def test_same_customer_is_limited_to_one_video_per_second(filedb, monkeypatch):
    from tests.unit.video_delivery_fakes import queued

    _, order_id = await queued(filedb, count=2)
    clock = [utc_now()]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])
    session = FlakySession()
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert len(session.attempted) == 1
    clock[0] += timedelta(seconds=1)
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert len(session.attempted) == 2


async def test_completed_sends_recover_order_state_without_repeating_media(filedb):
    from tests.unit.video_delivery_fakes import queued

    _, order_id = await queued(filedb, count=1)
    async with filedb() as db:
        await db.execute(update(VideoDelivery).values(status="sent", sent_message_id=123))
        await db.commit()
    session = FlakySession()
    assert await video_dispatch.dispatch(bot_with(session), filedb) == 0
    async with filedb() as db:
        assert (await Uow(db).orders.get(order_id)).status == "delivered"
    assert not session.attempted
