"""The Mini App and the retention of the free game: the editor's reminder hour and streak switch,
and the streak's field of a play."""

import json
from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import check
from tests.webapp.test_admin import _error, _send


async def test_the_reminder_hour_and_the_streak_are_shown_and_saved(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    editor = await _send(web, "GET", "/api/admin/editor")
    assert (editor["reminder_hour"], editor["streak_enabled"]) == (11, True)
    saved = await _send(
        web, "PATCH", "/api/admin/settings", {"reminder_hour": 0, "streak_enabled": False}
    )
    assert (saved["reminder_hour"], saved["streak_enabled"]) == (0, False)
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get_int("luck_reminder_hour") == 0
        assert await settings.get_bool("game_streak_bonus_enabled") is False


@pytest.mark.parametrize(
    "body", [{"reminder_hour": 24}, {"reminder_hour": -1}, {"reminder_hour": "9"}]
)
async def test_a_wrong_hour_is_refused(web: TestClient, body: dict) -> None:
    assert "Час напоминания" in await _error(web, "PATCH", "/api/admin/settings", body)


async def test_the_streak_switch_takes_only_true_or_false(web: TestClient) -> None:
    assert await _error(web, "PATCH", "/api/admin/settings", {"streak_enabled": 1})


@pytest.mark.usefixtures("new_game_on")
async def test_a_play_tells_its_streak_bonus(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _tier = await open_game(sessionmaker, prizes=((2, 1),))
    body = {"game_id": game_id, "tier_id": None, "request_id": "streak-0001"}
    resp = await web.post("/api/play", headers=auth(), json=body)
    answer = await resp.json()
    assert (answer["streak_bonus"], answer["streak_days"]) == (0, 1)  # stars on the first day
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    assert "streak" not in json.dumps(state)  # nothing about it before it is given


async def test_a_coupon_of_the_fourth_day_comes_with_its_own_day_and_after_a_reload(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")
    game_id, _tier = await open_game(sessionmaker, prizes=((2, 1),))
    now = utc_now()
    async with sessionmaker() as session:
        uow = Uow(session)
        for n in (1, 2, 3):
            day = (now + timedelta(hours=3) - timedelta(days=n)).date().isoformat()
            uow.add(
                GamePlay(user_id=PLAYER, game_id=game_id, free=True, day=day, request_id=f"old-{n}")
            )
        # an active equal won coupon ending sooner: dedup keeps it without creating a second one,
        # so both `offer.left` and `streak_gift.left` report its true remaining time
        promo = PromoCode(
            code="SOON",
            percent=25,
            scopes=["video"],
            owner_id=PLAYER,
            max_uses=1,
            per_user=1,
            active=True,
            expires_at=now + timedelta(hours=2),
        )
        uow.add(promo)
        await uow.flush()
        uow.add(WonDiscount(user_id=PLAYER, promo_id=promo.id, percent=25, won_at=now))
        await uow.commit()
    body = {"game_id": game_id, "tier_id": None, "request_id": "streak-0004"}
    played = await (await web.post("/api/play", headers=auth(), json=body)).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    for answer in (played, last):
        check(answer, "Play")
        gift = answer["streak_gift"]
        assert (gift["kind"], gift["amount"], answer["streak_days"]) == ("coupon", 25, 4)
        assert 7_000 < gift["left"] <= 7_200
        assert answer["offer"]["percent"] == 25 and answer["offer"]["left"] <= 7200
