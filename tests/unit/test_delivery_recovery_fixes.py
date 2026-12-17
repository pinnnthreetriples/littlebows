from datetime import timedelta

import pytest
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import CopyMessage, SendMessage
from sqlalchemy import delete, func, select, update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_delivery import UNKNOWN_OUTCOME
from shop_bot.services import video_delivery
from shop_bot.services.lifetime import utc_now
from tests.unit.stars_fakes import CONFIG, OWNER, row
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries, queued
from tests.unit.video_note_expect import MANAGER, NOTE, buttons


@pytest.fixture
def clock(monkeypatch):
    value = [utc_now() + timedelta(minutes=1)]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: value[0])
    return value


async def cached(maker, clock):
    invoice_id, order_id = await queued(maker, count=1)
    async with maker() as db:
        await db.execute(update(VideoLink).values(file_id="cached", media_kind="video"))
        await db.commit()
    session = FlakySession()
    async with maker() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    clock[0] += timedelta(seconds=2)
    return invoice_id, order_id, session


async def issue_count(maker):
    async with maker() as db:
        return await db.scalar(select(func.count()).select_from(VideoIssue))


async def test_stored_file_is_delivered_with_the_same_caption_as_a_copied_post(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert [m.media.caption for m in session.attempted] == [NOTE]
    assert [buttons(m.reply_markup) for m in session.attempted] == [[MANAGER]]
    assert [m.media.media for m in session.attempted] == ["cached"]


async def test_deleted_slot_is_replaced_and_paid_order_finishes(filedb, clock):
    invoice_id, order_id, session = await cached(filedb, clock)
    slot = (await deliveries(filedb))[0].slot_message_id
    session.error = lambda m: TelegramBadRequest(m, "Bad Request: message to edit not found")
    for _ in range(3):
        async with filedb() as db:
            await video_delivery.run(Uow(db), bot_with(session), order_id)
        clock[0] += timedelta(seconds=2)
    item = (await deliveries(filedb))[0]
    assert item.status == "sent" and item.sent_message_id != slot
    assert (await row(filedb, invoice_id)).status == "delivered"
    assert len([m for m in session.calls if isinstance(m, SendMessage)]) == 2
    assert len(session.attempted) == 2
    assert [m.message_id for m in session.attempted] == [slot, item.sent_message_id]


async def test_deleted_slot_recovery_is_bounded_and_can_be_resolved(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    async with filedb() as db:
        await db.execute(update(VideoDelivery).values(attempts=9))
        await db.commit()
    session.error = lambda m: TelegramBadRequest(m, "Bad Request: message to edit not found")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(filedb))[0]
    assert item.status == "uncertain" and item.slot_message_id is None
    clock[0] += timedelta(minutes=6)
    async with filedb() as db:
        uow = Uow(db)
        await video_delivery.run(uow, bot_with(session), order_id)
        assert await uow.deliveries.resolve(item.id, "pending", clock[0])
        await uow.commit()
    assert len(session.attempted) == 1


async def test_other_edit_errors_keep_slot_and_backoff(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    slot = (await deliveries(filedb))[0].slot_message_id
    session.error = lambda m: TelegramBadRequest(m, "Bad Request: wrong file identifier")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(filedb))[0]
    assert item.status == "pending" and item.slot_message_id == slot
    assert item.next_attempt_at == clock[0] + timedelta(minutes=5)


@pytest.mark.parametrize("ambiguous", [False, True])
async def test_refund_during_copy_releases_only_definitely_unsent_history(
    filedb, clock, monkeypatch, ambiguous
):
    _, order_id = await queued(filedb, count=1)

    async def refunded_request(*args):
        async with filedb() as db:
            uow = Uow(db)
            await uow.deliveries.cancel(order_id)
            await uow.commit()
        method = CopyMessage(chat_id=OWNER, from_chat_id=-100123, message_id=1)
        error = TelegramNetworkError if ambiguous else TelegramBadRequest
        raise error(method, "response lost" if ambiguous else "source unavailable")

    monkeypatch.setattr(video_delivery, "send_video", refunded_request)
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(FlakySession()), order_id)
    item = (await deliveries(filedb))[0]
    assert item.status == "cancelled"
    assert await issue_count(filedb) == int(ambiguous)  # it may have arrived: history stays
    if not ambiguous:
        async with filedb() as db:
            assert len(await Uow(db).videos.pick(OWNER, 1)) == 1


async def test_refund_after_lost_cached_edit_keeps_possible_delivery_history(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    session.error = lambda m: TelegramNetworkError(m, "response lost")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    item = (await deliveries(filedb))[0]
    assert item.last_error.startswith(UNKNOWN_OUTCOME)
    async with filedb() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
    assert await issue_count(filedb) == 1
    assert (await deliveries(filedb))[0].status == "cancelled"


async def test_later_rejection_does_not_erase_earlier_cached_ambiguity(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    session.error = lambda m: TelegramNetworkError(m, "response lost")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    clock[0] += timedelta(minutes=1)
    session.fail_at = 2
    session.error = lambda m: TelegramBadRequest(m, "wrong file identifier")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(filedb))[0].last_error.startswith(UNKNOWN_OUTCOME)


async def test_stale_worker_cannot_release_another_attempts_history(filedb, clock):
    _, order_id = await queued(filedb, count=1)
    item = (await deliveries(filedb))[0]
    async with filedb() as db:
        uow = Uow(db)
        assert await uow.deliveries.claim(item.id, clock[0], "owner")
        await uow.deliveries.cancel(order_id)
        await uow.deliveries.finish(item.id, "stale", proven_unsent=True, status="pending")
        await uow.commit()
    assert await issue_count(filedb) == 1
    assert (await deliveries(filedb))[0].status == "sending"


async def test_uncertain_alert_bypasses_fifty_young_pending(filedb, clock, monkeypatch):
    _, order_id = await queued(filedb, count=1)
    async with filedb() as db:
        await db.execute(
            update(VideoDelivery).values(last_error="source unavailable", created_at=clock[0])
        )
        db.add_all(
            VideoDelivery(
                order_id=order_id,
                position=n,
                url=f"https://t.me/c/123/{n}",
                last_error="source unavailable",
                created_at=clock[0],
            )
            for n in range(1, 50)
        )
        db.add(
            VideoDelivery(
                order_id=order_id,
                position=50,
                url="https://t.me/c/123/50",
                status="uncertain",
                last_error="response lost",
                created_at=clock[0],
            )
        )
        await db.commit()
    alerts = []

    async def notify(*args):
        alerts.append(args[3])
        return True

    monkeypatch.setattr(video_delivery, "to_admins", notify)
    async with filedb() as db:
        await video_delivery.alert(Uow(db), bot_with(FlakySession()), CONFIG)
    assert len(alerts) == 1 and "нужно ваше решение" in alerts[0]
    assert (await deliveries(filedb))[-1].alerted_at == clock[0]
    clock[0] += timedelta(minutes=11)
    async with filedb() as db:
        await video_delivery.alert(Uow(db), bot_with(FlakySession()), CONFIG)
    # One message for the order, not one per video.
    assert len(alerts) == 2 and "…и ещё 45" in alerts[1]


async def test_release_only_advances_unstarted_reveal_delay(filedb, clock):
    _, order_id = await queued(filedb, count=1)
    future = clock[0] + timedelta(minutes=1)
    async with filedb() as db:
        await db.execute(update(VideoDelivery).values(next_attempt_at=future))
        uow = Uow(db)
        await uow.deliveries.release(order_id, clock[0])
        await uow.commit()
    assert (await deliveries(filedb))[0].next_attempt_at == clock[0]
    async with filedb() as db:
        await db.execute(update(VideoDelivery).values(next_attempt_at=future, started_at=clock[0]))
        uow = Uow(db)
        await uow.deliveries.release(order_id, clock[0])
        await uow.commit()
    assert (await deliveries(filedb))[0].next_attempt_at == future
    async with filedb() as db:
        await db.execute(update(VideoDelivery).values(started_at=None, attempts=1))
        uow = Uow(db)
        await uow.deliveries.release(order_id, clock[0])
        await uow.commit()
    assert (await deliveries(filedb))[0].next_attempt_at == future


async def test_enqueue_not_before_is_durable_and_release_advances_it(filedb, clock):
    _, order_id = await queued(filedb, count=1)
    future = clock[0] + timedelta(seconds=30)
    async with filedb() as db:
        await db.execute(delete(VideoDelivery))
        uow = Uow(db)
        order = await uow.orders.get(order_id)
        assert order is not None
        assert await uow.deliveries.enqueue(order, not_before=future)
        await uow.commit()
    async with filedb() as db:
        uow = Uow(db)
        assert not await uow.deliveries.ids(clock[0])
        assert await uow.deliveries.ids(future)
        await uow.deliveries.release(order_id, clock[0])
        await uow.commit()
        assert await uow.deliveries.ids(clock[0])


async def test_unknown_edit_history_survives_deleted_slot_and_new_placeholder(filedb, clock):
    _, order_id, session = await cached(filedb, clock)
    session.error = lambda m: TelegramNetworkError(m, "response lost")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    clock[0] += timedelta(minutes=1)
    session.fail_at = 2
    session.error = lambda m: TelegramBadRequest(m, "message to edit not found")
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(filedb))[0].slot_message_id is None
    assert (await deliveries(filedb))[0].last_error.startswith(UNKNOWN_OUTCOME)
    clock[0] += timedelta(seconds=2)
    async with filedb() as db:
        await video_delivery.run(Uow(db), bot_with(session), order_id)
    assert (await deliveries(filedb))[0].slot_message_id is not None
    assert (await deliveries(filedb))[0].last_error.startswith(UNKNOWN_OUTCOME)
    async with filedb() as db:
        uow = Uow(db)
        await uow.deliveries.cancel(order_id)
        await uow.commit()
    assert await issue_count(filedb) == 1
