"""A buyer who blocked the bot: their videos wait without retries and go out when they return."""

from datetime import timedelta

import pytest
from aiogram.exceptions import TelegramForbiddenError
from sqlalchemy import update

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import video_delivery
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import Unreachable
from tests.unit.stars_fakes import OWNER, row
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries, make_due, queued

BLOCKED = "Forbidden: bot was blocked by the user"


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    """Every pass of the queue is a minute later: backoff and rate gates never hide a retry."""
    now = [utc_now() + timedelta(minutes=1)]

    def tick():
        now[0] += timedelta(minutes=1)
        return now[0]

    monkeypatch.setattr(video_delivery, "utc_now", tick)


async def passes(maker, session, times=3):
    for _ in range(times):
        await make_due(maker)
        async with maker() as db:
            await video_delivery.run(Uow(db), bot_with(session))


async def is_blocked(maker, user_id=OWNER):
    async with maker() as db:
        return (await Uow(db).users.get(user_id)).blocked


async def test_blocked_bot_parks_the_order_without_retries(sessionmaker):
    await queued(sessionmaker)
    session = FlakySession(lambda m: TelegramForbiddenError(m, BLOCKED))
    await passes(sessionmaker, session)
    items = await deliveries(sessionmaker)
    assert len(session.attempted) == 1
    assert await is_blocked(sessionmaker)
    assert [i.status for i in items] == ["pending", "pending"]
    assert "blocked by the user" in items[0].last_error and items[1].attempts == 0


async def test_unblocked_buyer_gets_the_rest_at_once(sessionmaker):
    invoice_id, _ = await queued(sessionmaker)
    session = FlakySession(lambda m: TelegramForbiddenError(m, BLOCKED))
    await passes(sessionmaker, session, times=1)
    async with sessionmaker() as db:
        await Uow(db).users.unblock(OWNER)
        await db.commit()
    await passes(sessionmaker, session)
    assert [i.status for i in await deliveries(sessionmaker)] == ["sent", "sent"]
    assert (await row(sessionmaker, invoice_id)).status == "delivered"


async def test_refusal_about_the_channel_does_not_park_the_buyer(sessionmaker):
    await queued(sessionmaker, count=1)
    refusal = "Forbidden: bot is not a member of the channel chat"
    session = FlakySession(lambda m: TelegramForbiddenError(m, refusal))
    await passes(sessionmaker, session, times=1)
    assert not await is_blocked(sessionmaker)
    await passes(sessionmaker, session, times=1)  # an ordinary failure: tried again
    assert (await deliveries(sessionmaker))[0].status == "sent"


async def test_somebody_else_blocking_the_bot_holds_nobody(sessionmaker):
    await queued(sessionmaker, count=1)
    async with sessionmaker() as db:
        db.add(User(id=999, blocked=True))
        await db.commit()
    await passes(sessionmaker, FlakySession(), times=1)
    assert (await deliveries(sessionmaker))[0].status == "sent"


async def test_closed_discord_dms_park_like_a_blocked_bot(sessionmaker, monkeypatch):
    await queued(sessionmaker, count=1)
    calls = []

    async def closed(bot, uow, item, user_id):
        calls.append(item.id)
        raise Unreachable("DMs are closed")

    monkeypatch.setattr(video_delivery, "_sender", lambda item: closed)
    await passes(sessionmaker, FlakySession())
    assert len(calls) == 1 and await is_blocked(sessionmaker)


async def test_refund_cancels_a_parked_order(sessionmaker):
    _, order_id = await queued(sessionmaker)
    session = FlakySession(lambda m: TelegramForbiddenError(m, BLOCKED))
    await passes(sessionmaker, session, times=1)
    async with sessionmaker() as db:
        await Uow(db).deliveries.cancel(order_id)
        await db.execute(update(User).values(blocked=False))
        await db.commit()
    await passes(sessionmaker, session)
    assert len(session.attempted) == 1
    assert {i.status for i in await deliveries(sessionmaker)} == {"cancelled"}
