"""HTTP contract tests for temporarily paused «Лови шестерёнки» rounds in «Барабаны»."""

from datetime import UTC, datetime, timedelta
from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.webapp import api_reels
from tests.reels_setup import past, prize
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.reels_helpers import shop, spin


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def test_gears_pause_contract_over_api(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /api/reels distinguishes absent, paused, active, and consumed rounds; POST /api/reels/spin
    refuses paused gears with 409 gears_paused without spending a try or dropping the round, allows
    ordinary spins without gears during pause, and restores the round once restrictions lift."""
    base = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)
    clock = [base]
    monkeypatch.setattr(api_reels, "utc_now", lambda: clock[0].replace(tzinfo=None))
    monkeypatch.setattr(
        api_reels,
        "local_now",
        lambda cfg: clock[0].astimezone(cfg.tz).replace(tzinfo=None),
    )

    await shop(
        sessionmaker,
        prize("empty", 0, 50_000, 50_000),
        prize("stars", 5, 10_000, 10_000),
        prize("discount", 25, 20_000, 20_000),
        prize("coupon", 20, 20_000, 20_000),
        links=2,
        game_tries=5,
    )
    # 1. Absent round -> gears is None
    assert (await (await web.get("/api/reels", headers=auth())).json())["gears"] is None

    # 2. Active open round -> gears has no `paused` flag
    async with sessionmaker() as session:
        uow = Uow(session)
        offered = await past(uow, user_id=PLAYER, offers=True, at=base.replace(tzinfo=None))
        round_id = offered.play_id
        await uow.commit()
    active = (await (await web.get("/api/reels", headers=auth())).json())["gears"]
    assert active == {"round": round_id, "all": gears.ALL, "step": gears.STEP}

    # 3. Active coupon + <3 videos pauses gears -> GET /api/reels marks paused=True
    async with sessionmaker() as session:
        uow = Uow(session)
        play_row = await uow.games.play_by_id(round_id)
        assert play_row is not None
        await game_discount.grant(uow, play_row, 20, base.replace(tzinfo=None))
        await uow.commit()
    paused = (await (await web.get("/api/reels", headers=auth())).json())["gears"]
    assert paused == {"round": round_id, "all": gears.ALL, "step": gears.STEP, "paused": True}

    # 4. Stale spin naming the paused round -> 409 gears_paused, zero tries spent, round preserved
    status, body = await spin(web, "reel-paused-1", round=round_id, caught=8)
    assert (status, body["error"]) == (409, "gears_paused") and body["message"]
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None and user.game_tries == 5

    # 5. Ordinary spin without gears succeeds during pause and leaves the round paused
    status, normal = await spin(web, "reel-ordinary-1")
    assert status == 200 and normal["reels"]["gears"]["used"] is None
    assert (await (await web.get("/api/reels", headers=auth())).json())["gears"] == {
        "round": round_id,
        "all": gears.ALL,
        "step": gears.STEP,
        "paused": True,
    }

    # 6. After coupon expires, round resumes without paused flag; 8/8 succeeds and consumes it
    clock[0] = base + timedelta(hours=game_discount.HOURS + 1)
    resumed = (await (await web.get("/api/reels", headers=auth())).json())["gears"]
    assert resumed == {"round": round_id, "all": gears.ALL, "step": gears.STEP}
    status, won = await spin(web, "reel-resumed-1", round=round_id, caught=8)
    assert status == 200 and won["reels"]["kind"] != "empty" and won["reels"]["gears"]["used"] == 8

    # 7. After use, GET /api/reels returns None and re-using the spent round returns 409 gears_gone
    assert (await (await web.get("/api/reels", headers=auth())).json())["gears"] is None
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        tries_after = user.game_tries if user is not None else -1
    status, gone = await spin(web, "reel-reused-1", round=round_id, caught=8)
    assert (status, gone["error"]) == (409, "gears_gone")
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None and user.game_tries == tries_after
