import asyncio
from datetime import datetime, timedelta
from itertools import pairwise

import pytest
from aiogram.exceptions import TelegramRetryAfter
from aiogram.methods import EditMessageMedia
from sqlalchemy import select

from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos import video_delivery as video_delivery_repo
from shop_bot.repos import video_rate as rate
from shop_bot.repos.uow import Uow
from shop_bot.services import video_dispatch
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import RecordingSession
from tests.unit.stars_fakes import CONFIG
from tests.unit.video_delivery_fakes import bot_with

# Only a guard against a hang: a loaded CI machine takes many seconds over what is instant here.
PATIENCE = 60


async def prepare(maker, buyers):
    async with maker() as db:
        db.add_all(User(id=buyer) for buyer in set(buyers))
        await db.flush()
        for number, buyer in enumerate(buyers, 1):
            db.add(
                Order(
                    id=number,
                    user_id=buyer,
                    product_name="Video",
                    price_cents=100,
                    total_cents=100,
                    status="delivering",
                    source="video",
                    content="https://t.me/c/1234567890/1",
                )
            )
        await db.flush()
        db.add_all(
            VideoDelivery(
                order_id=number,
                position=0,
                url="https://t.me/c/1234567890/1",
                file_id="cached",
                media_kind="video",
                slot_message_id=number,
                next_attempt_at=utc_now(),
            )
            for number in range(1, len(buyers) + 1)
        )
        await db.commit()


class ControlledTelegram(RecordingSession):
    def __init__(self, expected, blocked=()):
        super().__init__()
        self.expected, self.blocked = expected, blocked
        self.release, self.reached = asyncio.Event(), asyncio.Event()
        self.requests, self.cancelled = [], []
        self.inflight = self.peak = 0

    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, EditMessageMedia):
            self.requests.append((method.chat_id, asyncio.get_running_loop().time()))
            self.inflight += 1
            self.peak = max(self.peak, self.inflight)
            if len(self.requests) == self.expected:
                self.reached.set()
            try:
                if method.chat_id in self.blocked:
                    await self.release.wait()
            except asyncio.CancelledError:
                self.cancelled.append(method.chat_id)
                raise
            finally:
                self.inflight -= 1
        return await super().make_request(bot, method, timeout)


def start(maker, transport, workers=8):
    stop = asyncio.Event()
    config = CONFIG.model_copy(update={"video_delivery_workers": workers})
    task = asyncio.create_task(video_dispatch.forever(bot_with(transport), maker, config, stop))
    return stop, task


async def close(stop, task, transport):
    stop.set()
    transport.release.set()
    await asyncio.wait_for(task, PATIENCE)


async def test_slow_recipient_does_not_hold_up_other_customers(filedb):
    await prepare(filedb, [1, 2, 3, 4])
    transport = ControlledTelegram(expected=4, blocked={1})
    stop, task = start(filedb, transport, workers=2)
    try:
        # Real time and the production loop: the first HTTP never completes here.
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
        assert transport.peak == 2
        stop.set()
        await asyncio.sleep(0)
        assert not task.done()  # Graceful stop waits for that HTTP request.
        async with filedb() as db:
            first = await db.scalar(select(VideoDelivery).where(VideoDelivery.order_id == 1))
            assert first.status == "sending"
    finally:
        await close(stop, task, transport)
    async with filedb() as db:
        assert {row.status for row in await db.scalars(select(VideoDelivery))} == {"sent"}


@pytest.mark.parametrize("workers", [1, 3, 8])
async def test_pool_is_bounded_and_stop_does_not_take_more_work(filedb, workers):
    buyers = list(range(1, workers + 5))
    await prepare(filedb, buyers)
    transport = ControlledTelegram(expected=workers, blocked=set(buyers))
    stop, task = start(filedb, transport, workers=workers)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
        assert transport.peak == workers
        stop.set()
        await asyncio.sleep(0)
        assert not task.done()
    finally:
        await close(stop, task, transport)
    assert len(transport.requests) == workers
    async with filedb() as db:
        rows = list(await db.scalars(select(VideoDelivery)))
        assert sum(row.status == "pending" for row in rows) == 4


async def test_cancellation_closes_workers_and_keeps_durable_claims(filedb):
    await prepare(filedb, [1, 2, 3])
    transport = ControlledTelegram(expected=2, blocked={1, 2, 3})
    stop, task = start(filedb, transport, workers=2)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert sorted(transport.cancelled) == [1, 2]
        assert transport.inflight == 0
        async with filedb() as db:
            rows = list(await db.scalars(select(VideoDelivery)))
            assert sum(row.status == "sending" for row in rows) == 2
            assert sum(row.status == "pending" for row in rows) == 1
    finally:
        stop.set()
        transport.release.set()
        await asyncio.gather(task, return_exceptions=True)


async def test_live_scheduler_preserves_global_and_buyer_budgets(filedb, monkeypatch):
    # The budgets are kept when a send is claimed (repos/video_rate.reserve), so that is where it
    # is timed: the HTTP request follows a claim after a delay that a loaded CI machine stretches
    # unevenly, and timing it there made this test fail now and then by a few milliseconds.
    granted: list[tuple[int, datetime]] = []

    async def timed(session, user_id, now):
        ready = await rate.reserve(session, user_id, now)
        if ready == now:
            granted.append((user_id, now))
        return ready

    monkeypatch.setattr(video_delivery_repo, "reserve", timed)
    buyers = [1, 1, 1, *range(2, 25)]
    await prepare(filedb, buyers)
    transport = ControlledTelegram(expected=len(buyers))
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)
    assert sorted(buyer for buyer, _ in transport.requests) == sorted(buyers)
    assert sorted(buyer for buyer, _ in granted) == sorted(buyers)
    times = [when for _, when in granted]
    assert all(later - earlier >= timedelta(seconds=0.05) for earlier, later in pairwise(times))
    assert all(
        times[index + 20] - when >= timedelta(seconds=1) for index, when in enumerate(times[:-20])
    )
    same_buyer = [when for buyer, when in granted if buyer == 1]
    assert len(same_buyer) == 3
    assert all(later - earlier >= timedelta(seconds=1) for earlier, later in pairwise(same_buyer))


async def test_retry_wait_and_failure_do_not_stop_other_sessions(filedb):
    await prepare(filedb, [1, 2, 3])

    class LimitedTelegram(ControlledTelegram):
        async def make_request(self, bot, method, timeout=None):
            response = await super().make_request(bot, method, timeout)
            if isinstance(method, EditMessageMedia) and method.chat_id == 1:
                raise TelegramRetryAfter(method, "slow down", retry_after=90)
            return response

    transport = LimitedTelegram(expected=3)
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)
    async with filedb() as db:
        rows = list(await db.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        assert [row.status for row in rows] == ["pending", "sent", "sent"]
        assert rows[0].next_attempt_at > utc_now()
        assert (await Uow(db).orders.get(2)).status == "delivered"


async def test_worker_exception_does_not_stop_scheduler(filedb, monkeypatch):
    await prepare(filedb, [1, 2])
    original, failed = video_dispatch.run, []

    async def fail_once(uow, bot, *, item_id):
        if not failed:
            failed.append(item_id)
            raise RuntimeError("temporary worker failure")
        await original(uow, bot, item_id=item_id)

    monkeypatch.setattr(video_dispatch, "run", fail_once)
    transport = ControlledTelegram(expected=2)
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)
    assert len(failed) == 1
    async with filedb() as db:
        assert {row.status for row in await db.scalars(select(VideoDelivery))} == {"sent"}


async def test_scheduler_recovers_from_temporary_database_read_failure(filedb, monkeypatch):
    await prepare(filedb, [1])
    original, failed = video_dispatch._items, []

    async def fail_once(maker, limit):
        if not failed:
            failed.append(True)
            raise RuntimeError("database temporarily unavailable")
        return await original(maker, limit)

    monkeypatch.setattr(video_dispatch, "_items", fail_once)
    transport = ControlledTelegram(expected=1)
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)
    assert failed == [True]
