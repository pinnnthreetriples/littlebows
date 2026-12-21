"""Shared pieces of the stars withdrawal's tests."""

from datetime import timedelta

from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.deck_helpers import give, user_row

DAYS = 21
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


async def enter(web: TestClient) -> dict:
    resp = await web.post("/api/room/enter", headers=auth(), json={})
    assert resp.status == 200
    return await resp.json()


async def take(web: TestClient, request_id: str = "wd-req-00001") -> ClientResponse:
    return await web.post("/api/withdraw", headers=auth(), json={"request_id": request_id})


async def window(maker: async_sessionmaker, days_ago: float | None) -> None:
    """The player's window began `days_ago` days ago (None: no window)."""
    started = None if days_ago is None else utc_now() - timedelta(days=days_ago)
    async with maker() as session:
        await session.execute(
            update(User).where(User.id == PLAYER).values(withdraw_started_at=started)
        )
        await session.commit()


async def ready(maker: async_sessionmaker, stars: int = 650) -> None:
    """A player with `stars` whose window is over and who met deposit and 1x wager gates."""
    await give(maker, keys=1, stars=stars)
    await deposit(maker, stars=50, wager=max(stars, MIN))
    await window(maker, DAYS + 1)


__all__ = [
    "DAYS",
    "MIN",
    "deposit",
    "enter",
    "give",
    "ready",
    "state",
    "take",
    "user_row",
    "window",
]


async def wager_once(maker: async_sessionmaker) -> None:
    """Wagering of 1× the withdrawal (the default is 2×): the spins `deposit` records with `wager`
    let exactly `wager` stars out. For the tests of the withdrawal itself, not of its gate."""
    async with maker() as session:
        await Uow(session).settings.set("withdraw_wager_x", "1")
        await session.commit()
