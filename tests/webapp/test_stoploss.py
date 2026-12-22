"""The weekly correction of the paid wheel (services/games/stoploss.py): the owner's switch, the
recount at the first bought play of a week, its log in the editor."""

from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.payout import PayoutCorrection
from shop_bot.db.models.play_stats import PlayStat
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import play
from tests.webapp.test_admin import _error, _send

pytestmark = pytest.mark.usefixtures("new_game_on")
PAYOUT = "/api/admin/payout"
OTHER = 7002


async def _week(
    maker: async_sessionmaker, web: TestClient, spent: int, won: int, plays: int = 4
) -> tuple[int, int]:
    """A wheel that gives back half (a video of 5 plays in 10 % of them: the room pays 125 for a
    key, a play costs 25), and a week in which another player spent `spent` stars on `plays`
    bought plays and won `won`. The player has stars for a play and no free try left."""
    game_id, tier_id = await open_game(maker, prizes=((0, 90), (1, 10)), links=10)
    at = utc_now() - timedelta(days=2)
    async with maker() as session:
        uow = Uow(session)
        for sector in await uow.wallet.sectors():
            sector.stars, sector.weight = 125, 1
        user = await session.get(User, PLAYER)
        assert user is not None
        user.game_stars = 100
        uow.add(User(id=OTHER, first_name="Борис"))
        uow.add(StarMove(user_id=OTHER, amount=-spent, kind="spin", created_at=at))
        uow.add(StarMove(user_id=OTHER, amount=won, kind="win", created_at=at))
        for n in range(plays):
            uow.add(
                GamePlay(
                    user_id=OTHER,
                    game_id=game_id,
                    free=False,
                    request_id=f"week-play-{n}",
                    source="bought",
                    videos_count=0,
                    tries_count=0,
                    discount_pct=0,
                    created_at=at,
                )
            )
        await uow.settings.set("stoploss_min_plays", "4")
        await uow.commit()
    assert (await play(web, game_id, tier_id, "free-play-0001")).status == 200
    return game_id, tier_id


async def _log(maker: async_sessionmaker) -> list[PayoutCorrection]:
    async with maker() as session:
        return list(await session.scalars(select(PayoutCorrection)))


async def test_it_is_off_until_the_owner_turns_it_on(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _week(sessionmaker, web, spent=1000, won=800)
    assert (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).status == 200
    assert await _log(sessionmaker) == []
    state = (await _send(web, "GET", "/api/admin/editor", None))["pool"]["payout"]["stoploss"]
    assert (state["enabled"], state["factor"], state["last"]) == (False, 1.0, [])
    assert (state["min_plays"], state["days"]) == (4, 7)


async def test_the_first_bought_play_of_a_week_recounts_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _week(sessionmaker, web, spent=1000, won=800)  # 80 % given, 50 % set
    pool = (await _send(web, "PUT", PAYOUT, {"stoploss": True}))["pool"]
    assert pool["payout"]["stoploss"]["enabled"] is True
    for n in range(2):
        assert (await play(web, game_id, tier_id, f"paid-play-000{n}", pay="stars")).status == 200
    (row,) = await _log(sessionmaker)  # the second play is in the same week
    assert (row.plays, row.spent, row.paid_out) == (4, 1000, 800)
    assert row.target == pytest.approx(0.5) and row.factor == pytest.approx(0.625)
    state = (await _send(web, "GET", "/api/admin/editor", None))["pool"]["payout"]["stoploss"]
    assert state["factor"] == 0.625
    assert state["last"][0]["fact"] == 0.8 and state["last"][0]["plays"] == 4


async def test_the_return_of_the_reports_never_moves_the_odds(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The plays' records say the bought tries gave back 4 stars for 1; the correction still
    counts the room's stars by the spent ones."""
    game_id, tier_id = await _week(sessionmaker, web, spent=1000, won=800)
    async with sessionmaker() as session:
        uow = Uow(session)
        config = await uow.play_stats.config("pool", "week", {"plan": {"key": 400}})
        week = select(GamePlay).where(GamePlay.request_id.like("week-play-%"))
        for row in (await session.scalars(week)).all():
            row.videos_count = 1
            uow.add(PlayStat(play_id=row.id, config_id=config, weights={}, cost=100))
        await uow.commit()
    assert (await _send(web, "GET", "/api/admin/economy", None))["money"]["return"] == 4.0
    await _send(web, "PUT", PAYOUT, {"stoploss": True})
    assert (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).status == 200
    (row,) = await _log(sessionmaker)
    assert (row.spent, row.paid_out) == (1000, 800) and row.factor == pytest.approx(0.625)


async def test_too_few_plays_are_not_judged(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _week(sessionmaker, web, spent=1000, won=800, plays=3)
    await _send(web, "PUT", PAYOUT, {"stoploss": True})
    assert (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).status == 200
    (row,) = await _log(sessionmaker)
    assert (row.plays, row.factor) == (3, 1.0)


async def test_turning_it_off_gives_the_owners_weights_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _week(sessionmaker, web, spent=1000, won=800)
    await _send(web, "PUT", PAYOUT, {"stoploss": True})
    assert (await play(web, game_id, tier_id, "paid-play-0001", pay="stars")).status == 200
    pool = (await _send(web, "PUT", PAYOUT, {"stoploss": False}))["pool"]
    assert (pool["payout"]["stoploss"]["enabled"], pool["payout"]["stoploss"]["factor"]) == (
        False,
        1.0,
    )
    await _error(web, "PUT", PAYOUT, {"stoploss": "yes"})
    await _error(web, "PUT", PAYOUT, {"stoploss": True, "rtp": 50, "hit": 45})
