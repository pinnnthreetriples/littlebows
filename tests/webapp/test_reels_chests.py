"""One video won in «Барабаны» comes as three chests, as in the other games (owner 2026-12-26), to a
page that can show them; the choice is /api/play/chest (services/games/chests.py)."""

import asyncio
from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import ReelSpin
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import peek
from shop_bot.services.games.deck import _settle_one
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp import api_reels
from shop_bot.webapp.keys import TASKS
from tests.analytics_capture import Recorder
from tests.reels_setup import prize
from tests.webapp.chest_helpers import chest_row, owned, pick
from tests.webapp.conftest import auth
from tests.webapp.deck_helpers import give, user_row
from tests.webapp.reels_helpers import shop, spin

pytestmark = pytest.mark.usefixtures("new_game_on")
PRICE = 3


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _won(web: TestClient, maker: async_sessionmaker, amount: int = 1) -> dict:
    await shop(maker, prize("videos", amount))
    status, body = await spin(web, "reel-0001", chests=True)
    assert status == 200
    return body


async def _waits(web: TestClient) -> list[int]:
    page = await (await web.get("/api/reels", headers=auth())).json()
    return [body["play_id"] for body in page["waits"]]


async def test_one_video_is_three_chests_and_waits_for_the_way_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    assert body["held"] is True and "cards" not in body
    assert (body["chests"]["count"], body["chests"]["price"]) == (3, 2 * PRICE)
    assert (body["reels"]["kind"], body["reels"]["amount"], body["videos"]) == ("videos", 1, 1)
    assert len((await owned(sessionmaker, body["order_id"]))[0]) == 3
    assert (await spin(web, "reel-0001"))[1]["chests"]["count"] == 3  # asked again, the same
    assert await _waits(web) == [body["play_id"]]
    assert (await pick(web, body["play_id"], "one", 1)).status == 200
    assert await _waits(web) == []


async def test_the_choice_is_written_down_on_the_spin_and_sends_no_event(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    play_id = (await _won(web, sessionmaker))["play_id"]
    await give(sessionmaker, tries=(0, 9))
    two = await (await pick(web, play_id, "some", price=PRICE, chests=[0, 2])).json()
    assert (two["taken"], two["rest"], two["tries"]) == ([0, 2], "held", 6)
    await asyncio.gather(*web.app[TASKS])
    async with sessionmaker() as session:
        play, spun = await session.get(GamePlay, play_id), await session.get(ReelSpin, play_id)
        assert play is not None and spun is not None
        assert (play.deck_kept, play.deck_sold, spun.late, spun.burned) == (2, 0, False, 0)
    assert analytics_events.events == []  # the page tells of the whole visit


async def test_sold_it_gives_a_key(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    body = await _won(web, sessionmaker)
    assert (await (await pick(web, body["play_id"], "sell")).json())["keys"] == 1
    assert (await user_row(sessionmaker)).game_keys == 1
    assert (await owned(sessionmaker, body["order_id"]))[1:] == ("cancelled", 0)


async def test_left_with_no_answer_the_first_video_is_his(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    first = (await owned(sessionmaker, body["order_id"]))[0][0]
    async with sessionmaker() as session:
        await _settle_one(Uow(session), body["play_id"], utc_now())
        spun = await session.get(ReelSpin, body["play_id"])
        assert spun is not None and spun.late is True
    assert (await owned(sessionmaker, body["order_id"]))[0] == [first]
    row = await chest_row(sessionmaker, body["play_id"])
    assert (row.outcome, row.taken) == ("late", 1)


@pytest.mark.parametrize(("chests", "amount"), [(None, 1), ("yes", 1), (True, 2)])
async def test_a_page_from_before_them_and_a_bigger_win_get_cards(
    web: TestClient, sessionmaker: async_sessionmaker, chests: object, amount: int
) -> None:
    await shop(sessionmaker, prize("videos", amount))
    body = (await spin(web, "reel-0001", **({} if chests is None else {"chests": chests})))[1]
    assert "chests" not in body and len(body["cards"]) == amount
    async with sessionmaker() as session:
        assert await session.get(NewbieChest, body["play_id"]) is None


async def test_get_reels_returns_tease_peeks_when_previews_are_ready(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await shop(sessionmaker, prize("stars", 7), links=0)
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    async with sessionmaker() as session:
        link = VideoLink(url="https://t.me/c/123456/99")
        session.add(link)
        await session.flush()
        session.add(VideoPeek(link_id=link.id, state="ready", token="T" * 22))
        await session.commit()
    body = await (await web.get("/api/reels", headers=auth())).json()
    assert len(body["tease_peeks"]) == 1 and "T" * 22 in body["tease_peeks"][0]
