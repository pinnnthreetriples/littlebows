from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_delivery import VideoSendGate


async def reserve(session: AsyncSession, user_id: int, now: datetime) -> datetime:
    """Called under the delivery claim's writer lock; 20/s globally, 1/s per buyer."""
    scopes = {"global": timedelta(seconds=0.05), f"user:{user_id}": timedelta(seconds=1)}
    for scope in scopes:
        await session.execute(
            insert(VideoSendGate).values(scope=scope, ready_at=now).on_conflict_do_nothing()
        )
    gates = list(
        await session.scalars(select(VideoSendGate).where(VideoSendGate.scope.in_(scopes)))
    )
    ready = max([now, *(gate.ready_at for gate in gates)])
    if ready == now:
        for gate in gates:
            gate.ready_at = now + scopes[gate.scope]
        await session.flush()
    return ready
