import pytest
from aiogram.methods import CopyMessage, EditMessageMedia
from sqlalchemy import select

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import video_dispatch
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp import api
from shop_bot.webapp.server import _finish_deliveries
from tests.video_stock import stock
from tests.webapp.conftest import auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")


async def test_server_cleanup_preserves_unrevealed_prize_until_durable_deadline(
    web, sessionmaker, bot, monkeypatch
):
    monkeypatch.setattr(api, "REVEAL_WAIT", 30.0)
    game_id, tier_id = await open_game(sessionmaker, links=0, prizes=((1, 1),))
    async with sessionmaker() as db:
        await stock(Uow(db), ["https://t.me/c/1234567890/42"])
        await db.commit()
    response = await web.post(
        "/api/play",
        headers=auth(),
        json={
            "game_id": game_id,
            "tier_id": tier_id,
            "request_id": "shutdown-reveal-01",
        },
    )
    assert response.status == 200
    order_id = (await response.json())["order_id"]
    await _finish_deliveries(web.app)
    assert not [
        method for method in bot.session.calls if isinstance(method, CopyMessage | EditMessageMedia)
    ]
    async with sessionmaker() as db:
        item = await db.scalar(select(VideoDelivery).where(VideoDelivery.order_id == order_id))
        assert item.status == "pending" and item.next_attempt_at > utc_now()
    # The callback still works after the process has lost its in-memory reveal event.
    response = await web.post("/api/play/shown", headers=auth(), json={"order_id": order_id})
    assert response.status == 200
    assert await video_dispatch.dispatch(bot, sessionmaker) == 1
    assert len([method for method in bot.session.calls if isinstance(method, CopyMessage)]) == 1
