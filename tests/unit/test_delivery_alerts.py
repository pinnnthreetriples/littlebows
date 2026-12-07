"""The admins' alert about an order whose videos do not go out: one per order, with the buyer,
how far the order got and why; a reminder while a video waits for a person."""

from datetime import timedelta

import pytest
from sqlalchemy import update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_history import UNKNOWN_OUTCOME
from shop_bot.services import video_delivery
from shop_bot.services.delivery_alert import PARKED
from shop_bot.services.lifetime import utc_now
from tests.unit.stars_fakes import CONFIG, OWNER
from tests.unit.video_delivery_fakes import FlakySession, bot_with, deliveries, queued


@pytest.fixture
def clock(monkeypatch):
    now = [utc_now()]
    monkeypatch.setattr(video_delivery, "utc_now", lambda: now[0])
    return now


@pytest.fixture
def alerts(monkeypatch):
    sent = []

    async def notify(_uow, _bot, _config, text, rows):
        sent.append((text, rows))
        return True

    monkeypatch.setattr(video_delivery, "to_admins", notify)
    return sent


async def lost(maker, order_id, **values):
    """The order's first video is sent; the others wait for a person."""
    rows = await deliveries(maker)
    async with maker() as db:
        await db.execute(
            update(VideoDelivery).values(
                status="uncertain", last_error=UNKNOWN_OUTCOME + "reset", **values
            )
        )
        await db.execute(
            update(VideoDelivery).where(VideoDelivery.id == rows[0].id).values(status="sent")
        )
        await db.commit()


async def alert(maker):
    async with maker() as db:
        await video_delivery.alert(Uow(db), bot_with(FlakySession()), CONFIG)


async def test_one_alert_per_order_says_who_how_far_and_why(sessionmaker, clock, alerts):
    _, order_id = await queued(sessionmaker, count=3)
    await lost(sessionmaker, order_id)
    await alert(sessionmaker)
    await alert(sessionmaker)
    assert len(alerts) == 1
    text, rows = alerts[0]
    assert f"заказ №{order_id}" in text and f"id {OWNER}" in text
    assert "отправлено 1 из 3" in text and text.count("неизвестно, дошло ли") == 2
    assert rows[0][0].text == "📦 Открыть заказ"


async def test_admins_are_reminded_until_somebody_decides(sessionmaker, clock, alerts):
    _, order_id = await queued(sessionmaker, count=2)
    await lost(sessionmaker, order_id)
    await alert(sessionmaker)
    clock[0] += timedelta(minutes=29)
    await alert(sessionmaker)
    assert len(alerts) == 1
    clock[0] += timedelta(minutes=2)
    await alert(sessionmaker)
    assert len(alerts) == 2
    async with sessionmaker() as db:
        uow = Uow(db)
        assert await uow.deliveries.resolve(
            (await deliveries(sessionmaker))[1].id, "sent", clock[0]
        )
        await uow.commit()
    clock[0] += timedelta(hours=1)
    await alert(sessionmaker)
    assert len(alerts) == 2


async def test_reminders_stop_after_a_day(sessionmaker, clock, alerts):
    _, order_id = await queued(sessionmaker, count=2)
    await lost(sessionmaker, order_id, created_at=clock[0], alerted_at=clock[0])
    clock[0] += timedelta(hours=25)
    await alert(sessionmaker)
    assert not alerts


async def test_blocked_bot_is_told_as_nothing_to_do(sessionmaker, clock, alerts):
    await queued(sessionmaker, count=2)
    async with sessionmaker() as db:
        uow = Uow(db)
        await uow.users.mark_blocked([OWNER])
        await db.execute(
            update(VideoDelivery)
            .where(VideoDelivery.position == 0)
            .values(last_error="Forbidden: bot was blocked by the user")
        )
        await uow.commit()
    clock[0] += timedelta(minutes=11)
    await alert(sessionmaker)
    assert len(alerts) == 1 and PARKED in alerts[0][0]
    assert "отправлено 0 из 2" in alerts[0][0]


async def test_alert_nobody_got_is_sent_again(sessionmaker, clock, monkeypatch):
    _, order_id = await queued(sessionmaker, count=2)
    await lost(sessionmaker, order_id)
    tried = []

    async def unreachable(*args):
        tried.append(args[3])
        return False

    monkeypatch.setattr(video_delivery, "to_admins", unreachable)
    await alert(sessionmaker)
    await alert(sessionmaker)
    assert len(tried) == 2 and (await deliveries(sessionmaker))[1].alerted_at is None
