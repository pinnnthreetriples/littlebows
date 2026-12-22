"""«Барабаны» over the API: who gets in, a spin's answer, a run of spins, the refusals, the feed."""

from datetime import timedelta
from random import Random

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.reels import ReelPrize, ReelSpin
from shop_bot.db.models.shop import Order
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games.deck import settle_expired
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.games.wins_feed import wins_feed
from shop_bot.webapp import api_reels
from tests.analytics_capture import Recorder
from tests.reels_setup import prize, setup
from tests.webapp.conftest import ADMIN, PLAYER, auth

URL = "/api/reels/spin"


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _shop(maker: async_sessionmaker, *prizes: ReelPrize, on: bool = True, **user) -> None:
    async with maker() as session:
        uow = Uow(session)
        await setup(uow, *prizes, user_id=PLAYER, **{"game_tries": 5} | user)
        await uow.settings.set(SWITCH, "1" if on else "0")
        await uow.commit()


async def _spin(
    web: TestClient, request_id: str, user_id: int = PLAYER, **body
) -> tuple[int, dict]:
    sent = {"request_id": request_id} | body
    resp = await web.post(URL, headers=auth(user_id), json=sent)
    return resp.status, await resp.json() if resp.content_type == "application/json" else {}


async def test_only_admins_get_in_until_both_switches_are_on(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("stars", 7), on=False)

    async def seen(user_id: int) -> tuple[int, bool]:
        page = await web.get("/api/reels", headers=auth(user_id))
        state = await (await web.get("/api/state", headers=auth(user_id))).json()
        return page.status, state["reels"]

    assert await seen(PLAYER) == (404, False) and await seen(ADMIN) == (200, True)
    assert (await _spin(web, "reel-0001"))[0] == 404
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(GamePlay)) == 0
        await Uow(session).settings.set(SWITCH, "1")
        await session.commit()
    assert await seen(PLAYER) == (200, True)


async def test_the_whole_game_being_closed_closes_the_reels(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _shop(sessionmaker, prize("stars", 7))
    assert (await web.get("/api/reels", headers=auth())).status == 404
    assert "reels" not in await (await web.get("/api/state", headers=auth())).json()


async def test_the_page_lists_what_can_be_won(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("empty", 0), prize("stars", 7), prize("tries", 2, 0, 0))
    body = await (await web.get("/api/reels", headers=auth())).json()
    assert body == {
        "prizes": [{"kind": "stars", "amount": 7, "symbol": "horse", "length": 3, "rows": 1}],
        "choice_seconds": 6,
    }


async def test_a_star_win_shows_its_line_and_a_repeat_is_the_same_spin(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    analytics_events: Recorder,
) -> None:
    await _shop(sessionmaker, prize("stars", 7))
    status, body = await _spin(web, "reel-0001")
    assert status == 200 and body["stars_balance"] == 7 and body["free"] is True
    shown = body["reels"]
    assert (shown["kind"], shown["amount"], len(shown["lines"])) == ("stars", 7, 1)
    line = shown["lines"][0]
    assert (
        line["n"] == 3
        and [shown["grid"][r][c] for c, r in enumerate(line["path"])][:3] == ["horse"] * 3
    )
    assert await _spin(web, "reel-0001") == (200, body)
    won = [e for e in analytics_events.events if e["event"] == "prize_won"]
    assert len(won) == 1
    assert (await _spin(web, "reel-0002"))[1]["tries"] == 4  # the free try is gone: a bought one


async def test_ten_spins_in_a_row_take_ten_tries(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("stars", 1), game_tries=9)
    left = [(await _spin(web, f"reel-10-{n:03}"))[1]["tries"] for n in range(10)]
    assert left == [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    assert await _spin(web, "reel-10-010") == (
        400,
        {"error": "no_tries", "message": (await _spin(web, "reel-10-011"))[1]["message"]},
    )


async def test_the_pause_is_between_spins_not_repeats(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    new_game_on: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _shop(sessionmaker, prize("stars", 1))
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 60.0)
    throttle.reset()
    assert (await _spin(web, "reel-0001"))[0] == 200
    assert (await _spin(web, "reel-0001"))[0] == 200
    status, body = await _spin(web, "reel-0002")
    assert status == 400 and "Слишком часто" in body["message"]


async def test_videos_wait_for_the_choice_and_come_back_on_entry(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("videos", 2))
    body = (await _spin(web, "reel-0001"))[1]
    assert body["held"] is True and len(body["cards"]) == 2
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["play_id"], last["reels"]) == (body["play_id"], body["reels"])
    sent = {"play_id": body["play_id"], "sell": [body["cards"][0]["id"]]}
    chosen = await web.post("/api/play/choose", headers=auth(), json=sent)
    assert chosen.status == 200


@pytest.mark.parametrize("kind", ["discount", "coupon"])
async def test_a_discount_comes_as_chests_and_a_coupon_as_an_offer(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, kind: str
) -> None:
    await _shop(sessionmaker, prize(kind, 30))
    body = (await _spin(web, "reel-0001"))[1]
    assert (body["reels"]["kind"], body["discount"]) == (kind, 30)
    assert ("sale" in body, body["offer"] is not None) == (
        kind == "discount",
        kind == "coupon",
    )


@pytest.mark.parametrize(
    "body", [{"request_id": "x"}, {"request_id": "reel-0001", "pay": "usd"}, {}]
)
async def test_a_wrong_request_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, body: dict
) -> None:
    await _shop(sessionmaker, prize("stars", 7))
    assert (await web.post(URL, headers=auth(), json=body)).status == 400


async def test_stars_pay_for_a_spin_at_the_price_shown(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("stars", 1), game_tries=0, game_stars=30)
    assert (await _spin(web, "reel-0001"))[0] == 200  # the free one
    status, body = await _spin(web, "reel-0002", pay="stars", price=1)
    assert (status, body["error"]) == (409, "price_changed")
    status, body = await _spin(web, "reel-0002", pay="stars", price=25)
    assert (status, body["stars_balance"]) == (200, 30 + 1 - 25 + 1)
    assert (await _spin(web, "reel-0003", pay="stars", price=25))[1]["error"] == "no_stars"


async def test_star_wins_join_the_feed(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    await _shop(sessionmaker, prize("stars", 7))
    for n in range(5):
        await _spin(web, f"reel-000{n}")
    async with sessionmaker() as session:
        feed = await wins_feed(Uow(session))
    assert [(entry["kind"], entry["n"]) for entry in feed] == [("stars", 7)] * 5


async def _held(web: TestClient, maker: async_sessionmaker, waited: int) -> dict:
    """A spin that won two videos `waited` seconds ago."""
    await _shop(maker, prize("videos", 2))
    body = (await _spin(web, "reel-0001"))[1]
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
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _held(web, sessionmaker, 7)
    first, second = (card["id"] for card in body["cards"])
    assert (await _choose(web, body, [first], [first]))[0] == 400
    assert await _choose(web, body, [first], [second]) == (200, {"keys": 1, "sold": 1, "kept": 0})
    assert await _left(sessionmaker, body) == ("cancelled", 0, 1)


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


async def test_another_games_deck_does_not_burn(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _held(web, sessionmaker, 7)
    async with sessionmaker() as session:
        await session.execute(delete(ReelSpin))
        await session.commit()
    assert (await _choose(web, body, [], [body["cards"][0]["id"]]))[0] == 400
