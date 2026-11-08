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
    async with maker() as session:
        ids = await Uow(session).deliveries.ids(utc_now(), limit=workers)
    semaphore = asyncio.Semaphore(workers)

    async def worker(item_id: int) -> None:
        async with semaphore, maker() as session:
            try:
                await run(Uow(session), bot, item_id=item_id)
            except Exception as error:
                logger.exception(
                    "Video delivery %s failed; its durable state is retained: %s", item_id, error
                )

    await asyncio.gather(*(worker(item_id) for item_id in ids))
    if not ids:
        async with maker() as session:
            uow = Uow(session)
            for order_id in await uow.deliveries.ready_orders():
                await uow.deliveries.complete(order_id)
            await uow.commit()
    return len(ids)


async def forever(
    bot: Bot, maker: async_sessionmaker, config: Settings, stop: asyncio.Event
) -> None:
    while not stop.is_set():
        try:
            count = await dispatch(bot, maker, config.video_delivery_workers)
        except Exception:
            logger.exception("Video dispatch failed; retrying from the database")
            count = 0
        try:
            await asyncio.wait_for(stop.wait(), timeout=0.05 if count else 0.5)
        except TimeoutError:
            continue
