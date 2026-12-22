"""A won video of «Барабаны» burns when the player does not choose, and only then."""

from datetime import timedelta
from random import Random

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import ReelSpin
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services.games.deck import settle_expired
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.webapp import api_reels
from tests.analytics_capture import Recorder
from tests.reels_setup import prize
from tests.webapp.conftest import auth
from tests.webapp.reels_helpers import shop, spin


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _held(web: TestClient, maker: async_sessionmaker, waited: int) -> dict:
    """A spin that won two videos `waited` seconds ago."""
    await shop(maker, prize("videos", 2))
    body = (await spin(web, "reel-0001"))[1]
    async with maker() as session:
        play = await session.get(GamePlay, body["play_id"])
        assert play is not None and play.held_at is not None
        play.held_at -= timedelta(seconds=waited)
        await session.commit()
    return body


async def _choose(
    web: TestClient, body: dict, sell: list[int], burn: list[int]
) -> tuple[int, dict]:
    sent = {"play_id": body["play_id"], "sell": sell, "burn": burn}
    resp = await web.post("/api/play/choose", headers=auth(), json=sent)
    return resp.status, await resp.json()


async def _left(maker: async_sessionmaker, body: dict) -> tuple[str, int, int]:
    """The order's status, the videos the player still has and those written down as burned."""
    async with maker() as session:
        order = await session.get(Order, body["order_id"])
        spun = await session.get(ReelSpin, body["play_id"])
        assert order is not None and spun is not None
        issues = select(func.count()).select_from(VideoIssue)
        return order.status, int(await session.scalar(issues) or 0), spun.burned


async def test_burned_videos_are_neither_kept_nor_sold(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _held(web, sessionmaker, 7)
    ids = [card["id"] for card in body["cards"]]
    answer = {"keys": 0, "sold": 0, "kept": 0}
    assert await _choose(web, body, [], ids) == (200, answer)
    assert await _left(sessionmaker, body) == ("cancelled", 0, 2)
    assert await _choose(web, body, ids, []) == (200, answer)  # too late to sell them


async def test_one_video_is_sold_and_the_other_burns(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    analytics_events: Recorder,
) -> None:
    body = await _held(web, sessionmaker, 7)
    first, second = (card["id"] for card in body["cards"])
    assert (await _choose(web, body, [first], [first]))[0] == 400
    assert await _choose(web, body, [first], [second]) == (200, {"keys": 1, "sold": 1, "kept": 0})
    assert await _left(sessionmaker, body) == ("cancelled", 0, 1)
    chosen = [e["properties"] for e in analytics_events.events if e["event"] == "deck_choice"]
    assert chosen == [{"kept": 0, "sold": 1, "late": False, "game": "reels", "burned": 1}]


async def test_a_video_does_not_burn_before_its_time(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _held(web, sessionmaker, 3)
    status, refused = await _choose(web, body, [], [body["cards"][0]["id"]])
    assert status == 400 and "недоступен" in refused["message"]
    assert await _left(sessionmaker, body) == ("pending", 2, 0)


async def test_a_lost_connection_burns_nothing(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    new_game_on: None,
) -> None:
    body = await _held(web, sessionmaker, 16 * 60)  # the page never answered
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    assert await _left(sessionmaker, body) == ("delivered", 2, 0)
    async with sessionmaker() as session:
        spun = await session.get(ReelSpin, body["play_id"])
        assert spun is not None and spun.late  # not a video the player kept himself


async def test_another_games_deck_does_not_burn(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _held(web, sessionmaker, 7)
    async with sessionmaker() as session:
        await session.execute(delete(ReelSpin))
        await session.commit()
    assert (await _choose(web, body, [], [body["cards"][0]["id"]]))[0] == 400
