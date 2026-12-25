"""«Барабаны» on the website: a session of the site may look and spins nothing, as in every game."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH as WHOLE
from shop_bot.services.games.reels.terms import SWITCH
from tests.handlers.harness import TEST_TOKEN
from tests.reels_setup import written
from tests.webapp.conftest import open_game
from tests.webchat.conftest import BUYER, SITE
from tests.webchat.test_takeover import _dcs, _games, _guest, _signed_in


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE)


@pytest.mark.parametrize("who", ["guest", "buyer"])
async def test_a_site_session_spins_nothing(
    site: TestClient, sessionmaker: async_sessionmaker, who: str
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(WHOLE, "1")
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
        before = await written(uow)
    session_ = (await _guest(site))[0] if who == "guest" else None
    session_ = session_ or await _signed_in(site, sessionmaker, BUYER)
    headers = _dcs(await _games(site, session_))
    assert (await site.get("/api/reels", headers=headers)).status == 200
    state = await (await site.get("/api/state", headers=headers)).json()
    assert state["reels"] is True and state["telegram_only"]
    for path in ("/api/reels/spin", "/api/play/choose", "/api/play/sale"):
        resp = await site.post(path, headers=headers, json={"request_id": "site-reel-01"})
        assert (resp.status, (await resp.json())["error"]) == (403, "telegram_only"), path
    async with sessionmaker() as session:
        assert await written(Uow(session)) == before
