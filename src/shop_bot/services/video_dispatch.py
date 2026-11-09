"""Bounded workers with a durable backlog and shared Telegram rate budgets."""

import asyncio
import logging

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_delivery import run

logger = logging.getLogger(__name__)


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


async def forever(
    bot: Bot, maker: async_sessionmaker, config: Settings, stop: asyncio.Event
) -> None:
    active: set[asyncio.Task[None]] = set()
    stopped = asyncio.create_task(stop.wait())
    try:
        while not stop.is_set():
            active = {task for task in active if not task.done()}
            if len(active) >= config.video_delivery_workers:
                await asyncio.wait(active | {stopped}, return_when=asyncio.FIRST_COMPLETED)
                continue
            try:
                # Admit one request per tick; HTTP completion never holds up a free worker.
                ids = await _items(maker, 1)
            except Exception:
                logger.exception("Video dispatch failed; retrying from the database")
                ids = []
            if ids and not stop.is_set():
                active.add(asyncio.create_task(_deliver(bot, maker, ids[0])))
            try:
                await asyncio.wait_for(asyncio.shield(stopped), timeout=0.05 if ids else 0.5)
            except TimeoutError:
                continue
    except asyncio.CancelledError:
        for task in active:
            task.cancel()
        raise
    finally:
        stopped.cancel()
        await asyncio.gather(stopped, *active, return_exceptions=True)
