from datetime import timedelta

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import EditMessageMedia, SendMessage
from sqlalchemy import update
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery import VideoDeliveryRepo
from shop_bot.services import fulfil, video_delivery
from shop_bot.services.lifetime import utc_now
from tests.unit.stars_fakes import CONFIG, OWNER, row
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries, make_due, queued


async def prepared(maker):
    _, order_id = await queued(maker, count=1)
    async with maker() as db:
        await db.execute(update(VideoLink).values(file_id="cached", media_kind="video"))
        await db.commit()
    session = FlakySession()
    async with maker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(maker))[0]
    assert item.slot_message_id and item.status == "pending"
    await make_due(maker)
    return order_id, item.slot_message_id


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    ticks = [utc_now() + timedelta(minutes=1)]
    original = FlakySession.make_request
    monkeypatch.setattr(video_delivery, "utc_now", lambda: ticks[0])

    async def response(self, bot, method, timeout=None):
        try:
            return await original(self, bot, method, timeout)
        finally:
            ticks[0] += timedelta(seconds=2)

    monkeypatch.setattr(FlakySession, "make_request", response)


async def test_lost_edit_response_retries_same_message_automatically(sessionmaker):
    order_id, slot = await prepared(sessionmaker)
    session = FlakySession(lambda m: TelegramNetworkError(m, "response lost"))
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(sessionmaker))[0]
    assert item.status == "pending" and item.slot_message_id == slot
    await make_due(sessionmaker)
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(sessionmaker))[0].status == "sent"
    assert len(session.attempted) == 2
    assert all(isinstance(m, EditMessageMedia) and m.message_id == slot for m in session.attempted)
    assert not any(isinstance(m, SendMessage) for m in session.calls)


async def test_already_applied_edit_is_a_successful_delivery(sessionmaker):
    order_id, slot = await prepared(sessionmaker)
    session = FlakySession(lambda m: TelegramBadRequest(m, "message is not modified"))
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(sessionmaker))[0]
    assert item.status == "sent" and item.sent_message_id == slot


async def test_paid_cached_video_closes_only_after_media_is_installed(sessionmaker):
    invoice_id, order_id = await queued(sessionmaker, count=1)
    async with sessionmaker() as db:
        await db.execute(update(VideoLink).values(file_id="cached", media_kind="video"))
        await db.commit()
    session = FlakySession()
    bot = bot_with(session)
    async with sessionmaker() as db:
        assert not await fulfil.complete(Uow(db), bot, CONFIG, invoice_id)
    assert (await row(sessionmaker, invoice_id)).status == "delivering"
    assert (await row(sessionmaker, invoice_id)).notified_at is None
    async with sessionmaker() as db:
        assert await Uow(db).videos.issued_count(OWNER) == 0
    await make_due(sessionmaker)
    async with sessionmaker() as db:
        assert await fulfil.complete(Uow(db), bot, CONFIG, invoice_id)
        assert await fulfil.complete(Uow(db), bot, CONFIG, invoice_id)
    assert len(session.attempted) == 1
    assert (await row(sessionmaker, invoice_id)).status == "delivered"
    assert (await row(sessionmaker, invoice_id)).notified_at is not None
    async with sessionmaker() as db:
        assert await Uow(db).videos.issued_count(OWNER) == 1


async def test_restart_after_lost_edit_ack_keeps_original_slot(sessionmaker, monkeypatch):
    order_id, slot = await prepared(sessionmaker)
    original = VideoDeliveryRepo.finish

    async def fail_ack(self, item_id, token, **values):
        if values.get("status") == "sent":
            raise SQLAlchemyError("commit unavailable")
        await original(self, item_id, token, **values)

    monkeypatch.setattr(VideoDeliveryRepo, "finish", fail_ack)
    session = FlakySession()
    async with sessionmaker() as db:
        with pytest.raises(SQLAlchemyError):
            await video_delivery.run(Uow(db), bot_with(session), order_id)
    monkeypatch.setattr(VideoDeliveryRepo, "finish", original)
    async with sessionmaker() as db:
        await db.execute(update(VideoDelivery).values(started_at=utc_now() - timedelta(minutes=6)))
        await db.commit()
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(sessionmaker))[0].status == "pending"
    await make_due(sessionmaker)
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(sessionmaker))[0].status == "sent"
    assert [m.message_id for m in session.attempted] == [slot, slot]
