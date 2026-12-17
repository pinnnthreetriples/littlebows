"""How far a one-off broadcast has got (db/models/one_off.py): its steps are saved here, the
messages are sent by handlers/admin/broadcast_send.py."""

import asyncio
import logging
from datetime import timedelta

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.broadcast import Report
from shop_bot.services.lifetime import utc_now

logger = logging.getLogger(__name__)
RESUME_WITHIN = timedelta(hours=24)
SAVE_AGAIN = 5.0  # s before the next try when the database does not take a step


async def to_continue(maker: async_sessionmaker) -> list[int]:
    """The broadcasts a restart cut. One older than RESUME_WITHIN is dropped: its news is old."""
    fresh = []
    async with maker() as session:
        uow = Uow(session)
        for row in await uow.one_off.unfinished():
            if utc_now() - row.created_at <= RESUME_WITHIN:
                fresh.append(row.id)
                continue
            logger.warning("Broadcast %s is too old to continue, %s got it", row.id, row.delivered)
            await uow.one_off.finish(row.id)
        await uow.commit()
    return fresh


async def step(maker: async_sessionmaker, broadcast_id: int, cursor: int, last: Report) -> None:
    """Commits that `cursor`'s turn has come, and what became of the person before. Nobody is
    written to before this is saved, so it is tried until the database takes it."""
    while True:
        try:
            async with maker() as session:
                uow = Uow(session)
                counts = (last.delivered, len(last.blocked), last.failed)
                await uow.one_off.step(broadcast_id, cursor, *counts)
                await uow.users.mark_blocked(last.blocked)
                await uow.commit()
            return
        except SQLAlchemyError as error:
            logger.exception("Broadcast %s waits for the database: %s", broadcast_id, error)
            await asyncio.sleep(SAVE_AGAIN)
