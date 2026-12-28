"""«Барабаны» over the API: who gets in, a spin's answer, a run of spins, the refusals, the feed."""

import json
from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services import game_discount, throttle
from shop_bot.services.games import peek, streak
from shop_bot.services.games.hold import BURN_AFTER, HOLD_TIMEOUT
from shop_bot.services.games.reels import gears
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.grid import SYMBOLS
from shop_bot.services.games.sale import SALE_TIMEOUT
from shop_bot.services.games.wins_feed import wins_feed
from shop_bot.webapp import api_reels
from tests.analytics_capture import Recorder
from tests.reels_setup import pack, prize
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.contract_shapes import MOCKED
from tests.webapp.reels_helpers import URL, shop, spin

SHAPE = {"symbol": "s1", "length": 3, "rows": 1}


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def test_the_whole_game_being_closed_closes_the_reels(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    assert (await web.get("/api/reels", headers=auth())).status == 404
    assert (await spin(web, "reel-0001"))[0] == 404
    assert "reels" not in await (await web.get("/api/state", headers=auth())).json()


async def test_the_page_lists_what_can_be_won(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    never, paid = prize("tries", 2, 0, 0), prize("coupon", 20, 0, 2)
    await shop(sessionmaker, prize("empty", 0, 3, 1), prize("stars", 7), never, paid)
    body = await (await web.get("/api/reels", headers=auth())).json()
    assert body == {
        "open": True,
        "prizes": [
            {"kind": "stars", "amount": 7, "free": 0.25, "bought": 0.25} | SHAPE,
            {"kind": "coupon", "amount": 20, "free": 0, "bought": 0.5} | SHAPE,
        ],
        "choice_seconds": 6,
        "waits": [],
        "gears": None,
        "gears_next": 4,
        "last": None,
    }


def test_the_page_has_the_same_symbols_time_and_gears() -> None:
    """`tests/bot/reels-terms.json` is the list both sides keep: the page draws a picture for each
    of these symbols. A symbol's id is permanent, so a new one is only ever added."""
    kept = json.loads((MOCKED.parent / "reels-terms.json").read_text(encoding="utf-8"))
    assert kept == {
        "symbols": list(SYMBOLS),
        "choice_seconds": BURN_AFTER.total_seconds(),
        "wait_minutes": {
            "videos": HOLD_TIMEOUT.total_seconds() / 60,
            "discount": SALE_TIMEOUT.total_seconds() / 60,
        },
        "coupon_hours": game_discount.HOURS,
        "gears": {"all": gears.ALL, "step": gears.STEP},
    }


async def test_a_star_win_shows_its_line_and_a_repeat_is_the_same_spin(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    analytics_events: Recorder,
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    status, body = await spin(web, "reel-0001")
    assert status == 200 and body["stars_balance"] == 7 and body["free"] is True
    shown = body["reels"]
    assert (shown["kind"], shown["amount"], len(shown["lines"])) == ("stars", 7, 1)
    line = shown["lines"][0]
    assert (
        line["n"] == 3
        and [shown["grid"][r][c] for c, r in enumerate(line["path"])][:3] == ["s1"] * 3
    )
    assert shown["gears"] == {"offered": False, "used": None, "added": False, "next": 3}
    assert body["opened_now"] is True and body["withdraw"]["state"] == "run"
    assert await spin(web, "reel-0001") == (200, body)  # the first answer may have been lost
    assert (shown["paid"], shown["ticket"], shown["cost"]) == (False, "free", 0)
    paid = (await spin(web, "reel-0002"))[1]  # the free try is gone: a bought one
    assert (paid["tries"], paid["reels"]["paid"], paid["opened_now"]) == (4, True, False)
    assert (paid["reels"]["ticket"], paid["reels"]["cost"]) == ("bought", 0)
    assert analytics_events.events == []  # the page tells of the whole visit instead


async def test_a_spin_tells_its_cost_and_sends_no_event(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    analytics_events: Recorder,
) -> None:
    await shop(sessionmaker, prize("stars", 7), game_tries=1, game_stars=100)
    async with sessionmaker() as session:
        session.add(pack(1, 25, user_id=PLAYER, paid_at=None))
        await session.commit()
    await spin(web, "reel-0001")
    status, body = await spin(web, "reel-0002")
    assert (status, body["reels"]["ticket"], body["reels"]["cost"]) == (200, "bought", 25)
    assert body["stars_balance"] == 100 + 7 + 7
    assert analytics_events.events == []


async def test_ten_spins_in_a_row_take_ten_tries(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 1), game_tries=9)
    left = [(await spin(web, f"reel-10-{n:03}"))[1]["tries"] for n in range(10)]
    assert left == [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    assert await spin(web, "reel-10-010") == (
        400,
        {"error": "no_tries", "message": (await spin(web, "reel-10-011"))[1]["message"]},
    )


async def test_the_pause_is_between_spins_not_repeats(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await shop(sessionmaker, prize("stars", 1))
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 60.0)
    throttle.reset()
    assert (await spin(web, "reel-0001"))[0] == 200
    assert (await spin(web, "reel-0001"))[0] == 200
    status, body = await spin(web, "reel-0002")
    assert (status, body["error"]) == (429, "too_often") and "Слишком часто" in body["message"]


async def test_videos_wait_for_the_choice_and_not_as_the_last_play(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("videos", 2))
    body = (await spin(web, "reel-0001"))[1]
    assert body["held"] is True and len(body["cards"]) == 2
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None
    sent = {"play_id": body["play_id"], "sell": [body["cards"][0]["id"]]}
    chosen = await web.post("/api/play/choose", headers=auth(), json=sent)
    assert chosen.status == 200


@pytest.mark.parametrize("kind", ["discount", "coupon"])
async def test_a_discount_comes_as_chests_and_a_coupon_as_an_offer(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, kind: str
) -> None:
    await shop(sessionmaker, prize(kind, 30))
    body = (await spin(web, "reel-0001"))[1]
    assert (body["reels"]["kind"], body["discount"]) == (kind, 30)
    assert ("sale" in body, body["offer"] is not None) == (
        kind == "discount",
        kind == "coupon",
    )


@pytest.mark.parametrize(
    "body",
    [
        {"request_id": "x"},
        {},
        {"request_id": "reel-0001", "round": 1},
        {"request_id": "reel-0001", "caught": 3},
        {"request_id": "reel-0001", "round": 1, "caught": 9},
        {"request_id": "reel-0001", "round": 1, "caught": -1},
        {"request_id": "reel-0001", "round": "1", "caught": 1},
        {"request_id": "reel-0001", "round": 1, "caught": True},
    ],
)
async def test_a_wrong_request_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, body: dict
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    assert (await web.post(URL, headers=auth(), json=body)).status == 400


async def test_a_request_to_pay_with_the_games_stars_takes_none(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 1), game_tries=0, game_stars=30)
    assert (await spin(web, "reel-0001"))[0] == 200  # the free one
    status, body = await spin(web, "reel-0002", pay="stars", price=25)
    assert (status, body["error"]) == (400, "no_tries")
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None and user.game_stars == 30 + 1


async def test_star_wins_join_the_feed(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    for n in range(5):
        await spin(web, f"reel-000{n}")
    async with sessionmaker() as session:
        feed = await wins_feed(Uow(session))
    assert [(entry["kind"], entry["n"]) for entry in feed] == [("stars", 7)] * 5


@pytest.mark.parametrize("kind", ["stars", "tries"])
async def test_an_admins_trial_wins_stay_out_of_the_feed(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, kind: str
) -> None:
    """He tries the reels before the players have them: nobody could have won that."""
    await shop(sessionmaker, prize(kind, 7), on=False)
    async with sessionmaker() as session:
        session.add(User(id=ADMIN, first_name="Анна", game_tries=9))
        await session.commit()
    for n in range(5):
        assert (await spin(web, f"reel-000{n}", ADMIN))[0] == 200
    async with sessionmaker() as session:
        assert await wins_feed(Uow(session)) == []


async def _refused(maker: async_sessionmaker) -> dict[str, int]:
    async with maker() as session:
        return await Uow(session).reels.stats.refusals("2000-01-01")


async def test_refusals_are_counted_by_their_reason(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
    analytics_events: Recorder,
) -> None:
    await shop(sessionmaker, prize("stars", 1), game_tries=0)
    assert (await spin(web, "reel-0001"))[0] == 200
    for n in range(2):
        assert (await spin(web, f"reel-100{n}"))[1]["error"] == "no_tries"
    assert (await spin(web, "reel-0002", round=1, caught=1))[1]["error"] == "gears_gone"
    assert await _refused(sessionmaker) == {"no_tries": 2, "gears_gone": 1}

    async def broken(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("no")

    monkeypatch.setattr(api_reels, "spin", broken)
    assert (await spin(web, "reel-0003"))[0] == 500
    assert (await spin(web, "reel-0004", user_id=ADMIN))[0] == 500  # an admin's check: not counted
    assert (await _refused(sessionmaker))["failed"] == 1
    told = [e["properties"] for e in analytics_events.events if e["event"] == "reels_refused"]
    assert told == [{"reason": "gears_gone"}, {"reason": "failed"}]


async def test_nothing_to_win_is_a_refusal_of_its_own(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await shop(sessionmaker, prize("videos", 1), links=0)
    status, body = await spin(web, "reel-0001")
    assert (status, body["error"]) == (409, "nothing_to_win") and body["message"]
    assert await _refused(sessionmaker) == {"nothing_to_win": 1}


async def test_a_spin_brings_the_daily_streaks_coupon_with_its_offer(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("game_streak_bonus_enabled", "1")
        await uow.commit()
    monkeypatch.setattr(streak, "ROUND", (streak.Gift(streak.COUPON_GIFT, 25),))
    _, body = await spin(web, "reel-0001")
    assert (body["streak_gift"]["kind"], body["streak_gift"]["amount"]) == ("coupon", 25)
    assert body["reels"]["kind"] == "stars" and body["offer"]["percent"] == 25
    assert (await spin(web, "reel-0002"))[1]["streak_gift"] is None  # once a day


async def test_get_reels_returns_tease_peeks_when_previews_are_ready(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await shop(sessionmaker, prize("stars", 7))
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    async with sessionmaker() as session:
        link = VideoLink(url="https://t.me/c/123456/99")
        session.add(link)
        await session.flush()
        session.add(VideoPeek(link_id=link.id, state="ready", token="T" * 22))
        await session.commit()
    body = await (await web.get("/api/reels", headers=auth())).json()
    assert len(body["tease_peeks"]) == 1 and "T" * 22 in body["tease_peeks"][0]
