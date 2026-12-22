"""A shop with «Барабаны» open to PLAYER, and a spin over the API."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels.terms import SWITCH
from tests.reels_setup import setup
from tests.webapp.conftest import PLAYER, auth

URL = "/api/reels/spin"


async def shop(maker: async_sessionmaker, *prizes: ReelPrize, on: bool = True, **user) -> None:
    async with maker() as session:
        uow = Uow(session)
        await setup(uow, *prizes, user_id=PLAYER, **{"game_tries": 5} | user)
        await uow.settings.set(SWITCH, "1" if on else "0")
        await uow.commit()


async def spin(web: TestClient, request_id: str, user_id: int = PLAYER, **body) -> tuple[int, dict]:
    sent = {"request_id": request_id} | body
    resp = await web.post(URL, headers=auth(user_id), json=sent)
    return resp.status, await resp.json() if resp.content_type == "application/json" else {}
