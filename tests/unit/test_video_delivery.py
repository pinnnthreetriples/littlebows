import asyncio
from datetime import timedelta
from uuid import uuid4

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError, TelegramRetryAfter
from aiogram.methods import EditMessageMedia
from sqlalchemy import update
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery import UNKNOWN_OUTCOME, VideoDeliveryRepo
from shop_bot.services import fulfil, video_delivery
from shop_bot.services.lifetime import utc_now
from tests.unit.stars_fakes import CONFIG, OWNER, row, sent
from tests.unit.video_delivery_fakes import (
    FlakySession,
    bot_with,
    deliveries,
    make_due,
    queued,
)


@pytest.fixture(autouse=True)
def telegram_clock(monkeypatch):
    clock = [utc_now() + timedelta(minutes=1)]
    original = FlakySession.make_request
    monkeypatch.setattr(video_delivery, "utc_now", lambda: clock[0])

    async def response(self, bot, method, timeout=None):
        try:
            return await original(self, bot, method, timeout)
        finally:
            clock[0] += timedelta(seconds=2)

    monkeypatch.setattr(FlakySession, "make_request", response)


async def test_one_paid_video_is_sent_and_acknowledged(sessionmaker):
    invoice_id, _ = await queued(sessionmaker, count=1)
    session = FlakySession()
    bot = bot_with(session)
    async with sessionmaker() as db:
        assert await fulfil.complete(Uow(db), bot, CONFIG, invoice_id)
        await fulfil.complete(Uow(db), bot, CONFIG, invoice_id)
    assert len(session.attempted) == 1
    assert (await deliveries(sessionmaker))[0].sent_message_id is not None
    assert (await row(sessionmaker, invoice_id)).notified_at is not None
    assert len(sent(bot, OWNER)) == 1


async def test_partial_failure_retries_only_unsent_video_after_restart(sessionmaker):
    invoice_id, _ = await queued(sessionmaker)
    first = FlakySession(lambda m: TelegramBadRequest(m, "source unavailable"), fail_at=2)
    async with sessionmaker() as db:
        assert not await fulfil.complete(Uow(db), bot_with(first), CONFIG, invoice_id)
    before = await deliveries(sessionmaker)
    assert [d.status for d in before] == ["sent", "pending"]
    assert (await row(sessionmaker, invoice_id)).notified_at is None
    await make_due(sessionmaker)
    recovered = FlakySession()
    async with sessionmaker() as db:
        await fulfil.deliver_paid(Uow(db), bot_with(recovered), CONFIG)
    after = await deliveries(sessionmaker)
    assert [d.status for d in after] == ["sent", "sent"]
    assert after[0].sent_message_id == before[0].sent_message_id
    assert len(recovered.attempted) == 1
    assert (await row(sessionmaker, invoice_id)).status == "delivered"


async def test_rate_limit_is_retried_only_after_telegram_deadline(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    session = FlakySession(lambda m: TelegramRetryAfter(m, "slow down", retry_after=90))
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    items = await deliveries(sessionmaker)
    assert items[0].status == "pending"
    assert items[0].next_attempt_at > utc_now() + timedelta(seconds=80)
    assert len(session.attempted) == 1


async def test_lost_answer_is_repeated_once_and_then_needs_admin_resolution(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    session = FlakySession(lambda m: TelegramNetworkError(m, "response lost"))
    async with sessionmaker() as db:
        uow = Uow(db)
        await video_delivery.run(uow, bot_with(session), order_id)
        await video_delivery.run(uow, bot_with(session), order_id)  # not before a minute passes
    first = (await deliveries(sessionmaker))[0]
    assert first.status == "pending" and first.last_error.startswith(UNKNOWN_OUTCOME)
    assert len(session.attempted) == 1
    session.fail_at = 2
    await make_due(sessionmaker)
    async with sessionmaker() as db:
        uow = Uow(db)
        await video_delivery.run(uow, bot_with(session), order_id)
        await make_due(sessionmaker)
        await video_delivery.run(uow, bot_with(session), order_id)
        await video_delivery.alert(uow, bot_with(session), CONFIG)
    items = await deliveries(sessionmaker)
    assert items[0].status == "uncertain" and items[0].alerted_at
    assert len(session.attempted) == 2
    async with sessionmaker() as db:
        uow = Uow(db)
        assert await uow.deliveries.resolve(items[0].id, "sent", utc_now())
        await uow.deliveries.complete(order_id)
        await uow.commit()
        await video_delivery.run(uow, bot_with(session))
    assert len(session.attempted) == 2


async def test_one_lost_answer_does_not_stop_the_order(sessionmaker):
    """Order 157: the connection dropped on one video and the rest never left."""
    invoice_id, order_id = await queued(sessionmaker, count=3)
    session = FlakySession(lambda m: TelegramNetworkError(m, "Connection reset by peer"), 2)
    for _ in range(6):
        await make_due(sessionmaker)
        async with sessionmaker() as db:
            await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert [i.status for i in await deliveries(sessionmaker)] == ["sent"] * 3
    assert len(session.attempted) == 4  # the lost one was sent again, once
    assert (await row(sessionmaker, invoice_id)).status == "delivered"


async def test_request_telegram_keeps_rejecting_is_left_to_a_person(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    session = FlakySession(lambda m: TelegramBadRequest(m, "message to copy not found"))
    for attempt in range(1, video_delivery.STUCK_AFTER + 3):
        session.fail_at = attempt
        await make_due(sessionmaker)
        async with sessionmaker() as db:
            await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(sessionmaker))[0]
    assert item.status == "uncertain" and not item.last_error.startswith(UNKNOWN_OUTCOME)
    assert len(session.attempted) == video_delivery.STUCK_AFTER


async def test_two_workers_send_each_video_once(filedb):
    _, order_id = await queued(filedb)
    session = FlakySession()

    async def worker():
        async with filedb() as db:
            await video_delivery.run(Uow(db), bot_with(session), order_id)

    await asyncio.gather(worker(), worker())
    assert len(session.attempted) == 2
    assert all(d.status == "sent" for d in await deliveries(filedb))


async def test_crash_after_claim_is_not_blindly_replayed(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    async with sessionmaker() as db:
        await db.execute(
            update(VideoDelivery).values(
                status="sending",
                token=uuid4().hex,
                started_at=utc_now() - timedelta(minutes=6),
            )
        )
        await db.commit()
    session = FlakySession()
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert not session.attempted
    assert (await deliveries(sessionmaker))[0].status == "uncertain"


async def test_cached_file_survives_deleted_source_post(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    async with sessionmaker() as db:
        await db.execute(update(VideoLink).values(file_id="cached-video", media_kind="video"))
        await db.commit()
    session = FlakySession()
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    await make_due(sessionmaker)
    async with sessionmaker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert len(session.attempted) == 1
    assert isinstance(session.attempted[0], EditMessageMedia)
    assert session.attempted[0].media.media == "cached-video"


async def test_lost_database_ack_does_not_repeat_successful_telegram_send(
    sessionmaker, monkeypatch
):
    _, order_id = await queued(sessionmaker, count=1)
    original = VideoDeliveryRepo.finish

    async def broken(*args, **kwargs):
        raise SQLAlchemyError("database unavailable")

    monkeypatch.setattr(VideoDeliveryRepo, "finish", broken)
    session = FlakySession()
    async with sessionmaker() as db:
        with pytest.raises(SQLAlchemyError):
            await video_delivery.run(Uow(db), bot_with(session), order_id)
    monkeypatch.setattr(VideoDeliveryRepo, "finish", original)
    async with sessionmaker() as db:
        await db.execute(update(VideoDelivery).values(started_at=utc_now() - timedelta(minutes=6)))
        await db.commit()
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert len(session.attempted) == 1
    assert (await deliveries(sessionmaker))[0].status == "uncertain"


async def test_old_queued_invoice_remains_recoverable(sessionmaker):
    invoice_id, _ = await queued(sessionmaker, count=1)
    async with sessionmaker() as db:
        found = await Uow(db).invoices.get(invoice_id)
        found.delivered_at = utc_now() - timedelta(days=3)
        await db.commit()
    session = FlakySession()
    async with sessionmaker() as db:
        await fulfil.deliver_paid(Uow(db), bot_with(session), CONFIG)
    assert len(session.attempted) == 1
    assert (await row(sessionmaker, invoice_id)).notified_at is not None


async def test_cancelled_delivery_cannot_be_sent(sessionmaker):
    _, order_id = await queued(sessionmaker)
    session = FlakySession()
    async with sessionmaker() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
        await video_delivery.run(uow, bot_with(session))
    assert not session.attempted
    assert all(d.status == "cancelled" for d in await deliveries(sessionmaker))


async def test_refund_during_http_request_cannot_requeue_the_cancelled_order(sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    item = (await deliveries(sessionmaker))[0]
    attempt = uuid4().hex
    async with sessionmaker() as db:
        uow = Uow(db)
        assert await uow.deliveries.claim(item.id, utc_now() + timedelta(minutes=1), attempt)
        await uow.commit()
        await uow.deliveries.cancel(order_id)
        await uow.commit()
        await uow.deliveries.finish(item.id, attempt, status="pending")
        await uow.commit()
    assert (await deliveries(sessionmaker))[0].status == "cancelled"
