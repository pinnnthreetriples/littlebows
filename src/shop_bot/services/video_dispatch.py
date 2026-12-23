"""Bounded workers with a durable backlog and shared Telegram rate budgets."""

import asyncio
import logging
from datetime import datetime

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos import video_wake
from shop_bot.repos.uow import Uow
from shop_bot.services import heartbeat
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_delivery import run

logger = logging.getLogger(__name__)
NEXT_ITEM = 0.05  # s between admitted items while the queue has work
LOOK_AGAIN = 10.0  # s at most between looks while idle: what no commit announces (a buyer back)


async def dispatch(bot: Bot, maker: async_sessionmaker, workers: int = 8) -> int:
    ids = await _items(maker, workers)
    await asyncio.gather(*(_deliver(bot, maker, item_id) for item_id in ids))
    return len(ids)


async def _items(maker: async_sessionmaker, limit: int) -> list[int]:
    async with maker() as session:
        uow = Uow(session)
        ids = await uow.deliveries.ids(utc_now(), limit=limit)
        if not ids:
            for order_id in await uow.deliveries.ready_orders():
                await uow.deliveries.complete(order_id)
            await uow.commit()
        return ids


async def _deliver(bot: Bot, maker: async_sessionmaker, item_id: int) -> None:
    try:
        async with maker() as session:
            await run(Uow(session), bot, item_id=item_id)
    except Exception as error:
        logger.exception(
            "Video delivery %s failed; its durable state is retained: %s", item_id, error
        )


async def _idle_for(maker: async_sessionmaker, now: datetime) -> float:
    """Seconds until a delivery waiting for its time at `now` (the look that found nothing) is
    due, at most LOOK_AGAIN: one that fell due since then is looked at at once. A queued one, a
    finished one and a stop wake the loop sooner."""
    async with maker() as session:
        due = await Uow(session).deliveries.next_due(now)
    if due is None:
        return LOOK_AGAIN
    return min(LOOK_AGAIN, max(NEXT_ITEM, (due - now).total_seconds()))


async def _pause(stopped: asyncio.Task, woken: asyncio.Event, seconds: float) -> None:
    woke = asyncio.create_task(woken.wait())
    try:
        await asyncio.wait({stopped, woke}, timeout=seconds, return_when=asyncio.FIRST_COMPLETED)
    finally:
        woke.cancel()
    woken.clear()


async def _next(maker: async_sessionmaker) -> tuple[list[int], float]:
    """The item to admit now, and how long to wait before the next look."""
    try:
        # Admit one request per tick; HTTP completion never holds up a free worker.
        looked = utc_now()
        ids = await _items(maker, 1)
        return ids, NEXT_ITEM if ids else await _idle_for(maker, looked)
    except Exception:
        logger.exception("Video dispatch failed; retrying from the database")
        return [], NEXT_ITEM * 10


async def forever(
    bot: Bot, maker: async_sessionmaker, config: Settings, stop: asyncio.Event
) -> None:
    active: set[asyncio.Task[None]] = set()
    stopped = asyncio.create_task(stop.wait())
    woken = asyncio.Event()
    video_wake.listen(woken)
    try:
        while not stop.is_set():
            heartbeat.VIDEOS.beat()
            active = {task for task in active if not task.done()}
            if len(active) >= config.video_delivery_workers:
                await asyncio.wait(active | {stopped}, return_when=asyncio.FIRST_COMPLETED)
                continue
            ids, wait = await _next(maker)
            if ids and not stop.is_set():
                task = asyncio.create_task(_deliver(bot, maker, ids[0]))
                task.add_done_callback(lambda _: woken.set())  # it may free the buyer's next
                active.add(task)
            await _pause(stopped, woken, wait)
    except asyncio.CancelledError:
        for task in active:
            task.cancel()
        raise
    finally:
        video_wake.forget(woken)
        stopped.cancel()
        await asyncio.gather(stopped, *active, return_exceptions=True)
