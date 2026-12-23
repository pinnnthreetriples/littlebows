"""What the job that sends lost prizes leaves alone: what the player has not chosen or bought yet, the
queue's videos, purchases, and what is too old."""

import asyncio
from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import ANNOUNCE_WINDOW
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.flaky_telegram import lost
from tests.webapp.conftest import LINKS
from tests.webapp.deck_helpers import choose, give
from tests.webapp.prize_helpers import MINUTE, Shop, untold, won
from tests.webapp.prize_helpers import bot as bot
from tests.webapp.prize_helpers import shop as shop
from tests.webapp.prize_helpers import telegram as telegram
from tests.webapp.test_sale_chests import _won

pytestmark = pytest.mark.usefixtures("new_game_on")
POST = "https://t.me/c/1234567890/42"


async def test_a_deck_waits_for_the_choice_and_the_job_sends_only_what_was_kept(
    web: TestClient, shop: Shop
) -> None:
    body = await won(web, shop.maker, deck=True)
    await shop.job(10 * MINUTE)
    assert shop.heard() == []
    shop.telegram.fail("Send", lost)
    assert (await choose(web, body["play_id"], [body["cards"][0]["id"]])).status == 200
    await asyncio.gather(*web.app[TASKS])
    shop.telegram.failure = None
    await shop.job(10 * MINUTE)
    [message] = shop.heard()
    assert len(set(LINKS) & set(message.splitlines())) == 1


async def test_the_chests_only_offered_are_never_sent(web: TestClient, shop: Shop) -> None:
    await _won(web, shop.maker)
    await give(shop.maker, stars=300)
    await shop.job(25 * MINUTE)
    assert shop.heard() == []


@pytest.mark.parametrize("status", ["pending", "sent", "uncertain"])
async def test_a_queued_prize_is_the_queues_business(shop: Shop, status: str) -> None:
    order_id = await untold(shop.maker, content=POST)
    async with shop.maker() as session:
        uow = Uow(session)
        order = await uow.orders.get(order_id)
        assert order is not None and await uow.deliveries.enqueue(order)
        order.status = "delivered"
        await session.execute(update(VideoDelivery).values(status=status))
        await uow.commit()
    await shop.job(5 * MINUTE)
    assert shop.heard() == []


@pytest.mark.parametrize("source", ["video", "premium", "shop"])
async def test_a_purchase_is_not_the_jobs(shop: Shop, source: str) -> None:
    await untold(shop.maker, source=source)
    await shop.job(5 * MINUTE)
    assert shop.heard(LINKS[0]) == []


@pytest.mark.parametrize(
    ("ago", "count"),
    [(ANNOUNCE_WINDOW - 2 * MINUTE, 1), (ANNOUNCE_WINDOW + 2 * MINUTE, 0)],
    ids=["just in time", "too late"],
)
async def test_a_prize_nobody_told_of_is_told_for_a_limited_time(
    shop: Shop, ago: timedelta, count: int
) -> None:
    await untold(shop.maker, created_at=utc_now() - ago)
    await shop.job(MINUTE)
    assert len(shop.heard()) == count
