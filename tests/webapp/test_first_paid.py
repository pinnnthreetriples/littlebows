"""A player's first bought plays draw «1 видео» and «+1 попытка» more often
(services/games/first_paid.py); the owner sets how many and how much in the editor."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePrize
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import first_paid, new_game
from shop_bot.services.games.economics import check_live_rtp
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import play
from tests.webapp.test_admin import _error, _send

pytestmark = pytest.mark.usefixtures("new_game_on")
PAYOUT = "/api/admin/payout"


def test_only_the_small_wins_are_boosted() -> None:
    prizes = [
        GamePrize(videos_count=v, tries_count=t, discount_pct=d)
        for v, t, d in (
            (0, 0, 0),
            (1, 0, 0),
            (0, 1, 0),
            (5, 0, 0),
            (0, 3, 0),
            (0, 0, 25),
            (1, 0, 0),
        )
    ]
    assert first_paid.weights(prizes, [550, 30, 250, 2, 20, 110, 0], 180) == (
        550,
        54,
        450,
        2,
        20,
        110,
        0,  # a prize that never comes out stays out
    )


async def test_the_first_bought_plays_and_no_more(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 10), (0, 90)), links=10)
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None
        user.game_stars = 500
        # a cheap room: twice as many keys keep within the return limit
        await Uow(session).wallet.set_sectors([(10, 1)] * 4)
        await session.commit()
    assert (await play(web, game_id, tier_id, "free-play-0001")).status == 200
    pool = (await _send(web, "PUT", PAYOUT, {"first_plays": 2, "first_boost": 200}))["pool"]
    first = pool["payout"]["first"]
    assert first == {"plays": 2, "boost": 200, "plays_max": 10, "boost_range": [100, 300]}
    seen: list[tuple[int, ...]] = []
    real = first_paid.weights
    monkeypatch.setattr(
        first_paid, "weights", lambda p, d, pct: seen.append(real(p, d, pct)) or real(p, d, pct)
    )
    for n in range(3):
        resp = await play(web, game_id, tier_id, f"paid-play-000{n}", pay="stars")
        assert resp.status == 200
    assert seen == [(20, 90), (20, 90)]  # the third bought play draws as set


async def test_the_owner_sets_it_within_its_ranges(web: TestClient) -> None:
    assert "Первых купленных" in await _error(
        web, "PUT", PAYOUT, {"first_plays": 11, "first_boost": 180}
    )
    assert "Насколько чаще" in await _error(
        web, "PUT", PAYOUT, {"first_plays": 3, "first_boost": 50}
    )
    await _error(web, "PUT", PAYOUT, {"first_plays": 3})
    await _error(web, "PUT", PAYOUT, {"first_plays": 3, "first_boost": 180, "rtp": 50})


@pytest.fixture
async def near_the_limit(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    """A bought play gives back 74 % of its price (0.4 keys, 46 stars each), a try of the biggest
    pack 82 %."""
    await open_game(sessionmaker, prizes=((1, 30), (5, 2), (0, 68)))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.set_sectors([(46, 1)] * 4)
        await uow.settings.set("game_try_price_stars", "25")
        await uow.commit()


@pytest.mark.usefixtures("near_the_limit")
async def test_the_first_plays_keep_within_the_return_limit(web: TestClient) -> None:
    said = await _error(web, "PUT", PAYOUT, {"first_plays": 10, "first_boost": 300})
    assert said.startswith("Щедрые первые купленные попытки. ") and "превышает лимит 85%" in said
    pool = (await _send(web, "GET", "/api/admin/editor"))["pool"]
    assert pool["payout"]["first"]["plays"] == 0  # nothing was written
    await _send(web, "PUT", PAYOUT, {"first_plays": 10, "first_boost": 105})
    await _send(web, "PUT", PAYOUT, {"first_plays": 0, "first_boost": 300})  # off: gives nothing


@pytest.mark.usefixtures("near_the_limit")
@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("PUT", "/api/admin/room", {"sectors": [{"stars": 47, "weight": 1}] * 4}),
        ("PATCH", "/api/admin/prizes/{video}", {"paid_weight": 31}),
    ],
)
async def test_the_wheel_and_the_room_are_judged_with_the_first_plays(
    web: TestClient, method: str, path: str, body: dict
) -> None:
    """Each of these changes is within the limit for the other plays, not for the first ones, which
    are judged at the lowest price a try is sold at too: a promo code gives it in any pack."""
    prizes = (await _send(web, "GET", "/api/admin/editor"))["pool"]["prizes"]
    path = path.format(video=next(p["id"] for p in prizes if p["videos"] == 1))
    await _send(web, "PUT", PAYOUT, {"first_plays": 5, "first_boost": 107})
    assert "Щедрые первые купленные попытки" in await _error(web, method, path, body)
    await _send(web, "PUT", PAYOUT, {"first_plays": 0, "first_boost": 107})
    await _send(web, method, path, body)


async def test_the_return_asked_for_is_judged_with_the_first_plays(web: TestClient) -> None:
    more = {"rtp": 75, "hit": 45}
    await _send(web, "PUT", PAYOUT, {"rtp": 50, "hit": 45})
    await _send(web, "PUT", PAYOUT, {"first_plays": 5, "first_boost": 120})
    assert "Щедрые первые купленные попытки" in await _error(web, "PUT", PAYOUT, more)
    await _send(web, "PUT", PAYOUT, {"first_plays": 0, "first_boost": 120})
    await _send(web, "PUT", PAYOUT, more)


@pytest.mark.usefixtures("near_the_limit")
async def test_a_closed_game_takes_any_first_plays_and_does_not_open_with_them(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set(new_game.SWITCH, "0")
        await session.commit()
    await _send(web, "PUT", PAYOUT, {"first_plays": 10, "first_boost": 300})
    async with sessionmaker() as session:  # what «🎡 Игра для всех» asks before it turns on
        with pytest.raises(Notice, match="Щедрые первые купленные попытки"):
            await check_live_rtp(Uow(session))
