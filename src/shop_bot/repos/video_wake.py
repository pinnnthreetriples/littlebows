"""The video dispatcher sleeps until a delivery may be due: a session that queued one, or made one
due now, wakes it once its transaction is committed (and visible to the dispatcher's own reads)."""

import asyncio

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

QUEUED = "video_delivery_queued"
_waiting: set[asyncio.Event] = set()


def mark(session: AsyncSession) -> None:
    """`session` queued a delivery: the dispatcher looks once it commits."""
    session.info[QUEUED] = True


def wake() -> None:
    for waiter in _waiting:
        waiter.set()


def listen(waiter: asyncio.Event) -> None:
    _waiting.add(waiter)


def forget(waiter: asyncio.Event) -> None:
    _waiting.discard(waiter)


@event.listens_for(Session, "after_commit")
def _committed(session: Session) -> None:
    if session.info.pop(QUEUED, False):
        wake()


@event.listens_for(Session, "after_rollback")
def _rolled_back(session: Session) -> None:
    session.info.pop(QUEUED, None)
