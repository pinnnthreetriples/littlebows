"""Shared pieces of the newbie's chests tests: a newbie one play away from the scenario's video,
with 🎁 videos marked in the beginners' archive."""

from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from tests.limits_off import set_enabled
from tests.unit.starter_fakes import STARTER, setup
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import play

TWO = 6  # the tries two videos cost (services/games/video_price.py)


async def newbie(maker: async_sessionmaker, gifts: int = 3) -> tuple[int, int]:
    """«Сценарий В» (+1, +1, video) alone, the wheel gives one video or one try, and `gifts`
    🎁 videos are marked. Returns (game id, tier id)."""
    game_id, tier_id = await open_game(maker, prizes=((1, 1),))
    await setup(maker)
    async with maker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id, 0, 1, tries_count=1)
        await uow.settings.set("game_streak_bonus_enabled", "0")  # its stars are not counted here
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, scenario.title == "Сценарий В")
        for link in await uow.video_starter.resolve(STARTER[:gifts]):
            assert await uow.video_starter.toggle_gift(link.id) is True
        await uow.commit()
    return game_id, tier_id


async def to_the_video(web: TestClient, maker: async_sessionmaker, gifts: int = 3) -> dict:
    """The newbie plays the scenario through; the body of the video's play."""
    game_id, tier_id = await newbie(maker, gifts)
    body: dict = {}
    for n in range(3):
        resp = await play(web, game_id, tier_id, request_id=f"chest-req-{n}", deck=True)
        assert resp.status == 200, await resp.text()
        body = await resp.json()
    return body


async def pick(
    web: TestClient,
    play_id: int,
    action: str,
    chest: int | None = None,
    user_id: int = PLAYER,
    price: int | None = TWO,
    chests: object = None,
) -> ClientResponse:
    """`price`: what the page shows for the two other videos; `chests`: those of «some»."""
    body = {"play_id": play_id, "action": action, "chest": chest, "price": price}
    body |= {} if chests is None else {"chests": chests}
    return await web.post("/api/play/chest", headers=auth(user_id), json=body)


async def chest_row(maker: async_sessionmaker, play_id: int) -> NewbieChest:
    async with maker() as session:
        row = await session.get(NewbieChest, play_id)
        assert row is not None
        return row


async def owned(maker: async_sessionmaker, order_id: int) -> tuple[list[str], str, int]:
    """The order's lines, its status and how many of its videos are the player's (issues)."""
    async with maker() as session:
        order = await session.get(Order, order_id)
        assert order is not None
        issues = await session.scalars(select(VideoIssue.id).where(VideoIssue.order_id == order_id))
        return order.content.splitlines(), order.status, len(list(issues))
