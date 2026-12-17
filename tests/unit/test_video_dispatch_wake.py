"""The idle dispatcher does not poll the database twice a second: it sleeps until the first
delivery waiting for its time is due, and a committed queue change wakes it at once."""

import asyncio
from datetime import timedelta

from sqlalchemy import update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import video_dispatch
from shop_bot.services.lifetime import utc_now
from tests.unit.test_video_dispatch_fairness import (
    PATIENCE,
    ControlledTelegram,
    close,
    prepare,
    start,
)


async def _due_in(maker, delay: timedelta) -> None:
    async with maker() as db:
        await db.execute(update(VideoDelivery).values(next_attempt_at=utc_now() + delay))
        await db.commit()


async def test_a_released_delivery_wakes_the_sleeping_dispatcher(filedb, monkeypatch) -> None:
    monkeypatch.setattr(video_dispatch, "LOOK_AGAIN", PATIENCE * 2)  # no look of its own
    await prepare(filedb, [1])
    await _due_in(filedb, timedelta(hours=1))
    transport = ControlledTelegram(expected=1)
    stop, task = start(filedb, transport)
    try:
        await asyncio.sleep(0.3)  # asleep: nothing is due for an hour
        assert not transport.requests
        async with filedb() as db:
            uow = Uow(db)
            await uow.deliveries.release(1, utc_now())
            await uow.commit()
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)


async def test_a_delivery_waiting_for_its_time_goes_when_due(filedb, monkeypatch) -> None:
    monkeypatch.setattr(video_dispatch, "LOOK_AGAIN", PATIENCE * 2)
    await prepare(filedb, [1])
    await _due_in(filedb, timedelta(seconds=0.5))
    transport = ControlledTelegram(expected=1)
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), PATIENCE)
    finally:
        await close(stop, task, transport)


async def test_a_delivery_due_between_two_looks_is_not_slept_over(filedb, monkeypatch) -> None:
    monkeypatch.setattr(video_dispatch, "LOOK_AGAIN", PATIENCE * 2)
    await prepare(filedb, [1])
    await _due_in(filedb, timedelta(hours=1))
    original = video_dispatch._items

    async def due_right_after(maker, limit):
        ids = await original(maker, limit)
        if not ids:  # it falls due after the look found nothing, before the sleep is measured
            await _due_in(filedb, timedelta(0))
        return ids

    monkeypatch.setattr(video_dispatch, "_items", due_right_after)
    transport = ControlledTelegram(expected=1)
    stop, task = start(filedb, transport)
    try:
        await asyncio.wait_for(transport.reached.wait(), 2)
    finally:
        await close(stop, task, transport)


async def test_an_empty_queue_is_looked_at_rarely(filedb, monkeypatch) -> None:
    looks = []
    original = video_dispatch._items

    async def counted(maker, limit):
        looks.append(limit)
        return await original(maker, limit)

    monkeypatch.setattr(video_dispatch, "_items", counted)
    transport = ControlledTelegram(expected=1)
    stop, task = start(filedb, transport)
    try:
        await asyncio.sleep(1.5)  # it looked 3–4 times in this while, every 0.5 s
    finally:
        await close(stop, task, transport)
    assert len(looks) == 1
