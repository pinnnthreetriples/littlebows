"""Shared pieces of the stars withdrawal's tests."""

from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import StarMove
from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.deck_helpers import give, user_row

MIN = 500


async def deposit(
    maker: async_sessionmaker, stars: int = 50, wager: int = 0, user_id: int = PLAYER
) -> None:
    """Records a lifetime top-up (and optional spin wager) so withdrawal gates pass in tests."""
    async with maker() as session:
        session.add(StarMove(user_id=user_id, amount=stars, kind="topup", ref=1))
        if wager > 0:
            session.add(StarMove(user_id=user_id, amount=-wager, kind="spin", ref=1))
        await session.commit()


async def state(web: TestClient, user_id: int = PLAYER) -> dict:
    body = await (await web.get("/api/state", headers=auth(user_id))).json()
    return body["withdraw"]


async def take(web: TestClient, request_id: str = "wd-req-00001") -> ClientResponse:
    return await web.post("/api/withdraw", headers=auth(), json={"request_id": request_id})


async def ready(maker: async_sessionmaker, stars: int = 650) -> None:
    """A player with `stars` who met deposit and 1x wager gates."""
    await give(maker, keys=1, stars=stars)
    await deposit(maker, stars=50, wager=max(stars, MIN))


__all__ = [
    "MIN",
    "deposit",
    "give",
    "ready",
    "state",
    "take",
    "user_row",
]


async def wager_once(maker: async_sessionmaker) -> None:
    """Wagering of 1× the withdrawal (the default is 2×): the spins `deposit` records with `wager`
    let exactly `wager` stars out. For the tests of the withdrawal itself, not of its gate."""
    async with maker() as session:
        await Uow(session).settings.set("withdraw_wager_x", "1")
        await session.commit()
