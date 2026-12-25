"""The new game's client (prototypes/minigames-next) reads the server's JSON through the shapes in
its `src/services/api.ts` and `game.ts`. This test builds the real answers of the API, reads those
shapes from the TypeScript (contract_shapes.py) and checks that every field the client counts on is
in the answer, with a JSON type the TypeScript type allows. A field marked `?` counts too when this
server always sends it (contract_shapes.ALWAYS). A field renamed on either side fails here, naming
it.

The page's own tests play against a server written by hand (`tests/bot/tg.ts`). What the real one
answers is kept in `tests/bot/server-shape.json`: a test here compares it with the real answers, and
`tests/bot/contract.spec.ts` compares the hand-written bodies with it. After a change of the server:
`UPDATE_SERVER_SHAPE=1 uv run pytest tests/webapp/test_next_game_contract.py`, then mend `tg.ts`."""

import json
import os
from collections.abc import AsyncIterator
from datetime import timedelta

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services import personal_discount
from shop_bot.services.games import peek, room
from shop_bot.services.lifetime import utc_now
from shop_bot.services.personal_discount import SCENARIO
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app
from tests.webapp.chest_helpers import pick
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import (
    ALWAYS,
    API_TS,
    MOCKED,
    SOMETIMES,
    check,
    check_answer,
    kinds,
    mismatches,
    optional_places,
    shapes,
)
from tests.webapp.deck_helpers import choose, give, play
from tests.webapp.reels_helpers import shapes_of_the_answers
from tests.webapp.test_game_discount_api import _game as coupon_game
from tests.webapp.test_game_discount_api import _play as play_coupon
from tests.webapp.test_sale_chests import _game as discount_game

pytestmark = pytest.mark.usefixtures("new_game_on")

# eight kinds of prizes: the wheel the client draws has eight sectors
PRIZES = ((1, 30), (2, 20), (3, 15), (4, 10), (5, 8), (6, 6), (7, 4), (8, 2))


@pytest.fixture
async def web(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> AsyncIterator[TestClient]:
    """The Mini App with a way to pay (Telegram Stars), as in production."""
    app = build_app(config, sessionmaker, bot, StarsBot(bot=bot))
    async with TestClient(TestServer(app)) as client:
        yield client


# ---- the parser itself ----
def test_the_parser_reads_the_shapes_the_client_uses() -> None:
    known = shapes(API_TS.read_text(encoding="utf-8"))
    used = {"ServerPrize", "ServerSector", "ServerState", "Play", "RoomSpin", "HistoryItem"}
    assert used <= set(known)
    sector = {m.name: m for m in known["ServerSector"].members}
    assert "id" not in sector and {"index", "prize_ids", "videos", "rarity"} <= set(sector)
    assert sector["chance"].optional and not sector["rarity"].optional
    assert mismatches({"index": 1}, known["ServerSector"], "S", known)  # the check does fail


def test_every_optional_field_is_known_to_be_always_or_sometimes_sent() -> None:
    """A new `?` in api.ts is put into one of the two lists, a field no longer there leaves them."""
    known = shapes(API_TS.read_text(encoding="utf-8"))
    marked = {place for name, shape in known.items() for place in optional_places(shape, name)}
    assert not ALWAYS & SOMETIMES
    assert marked == ALWAYS | SOMETIMES


def test_a_field_always_sent_is_missed_though_the_client_marks_it_optional() -> None:
    with pytest.raises(AssertionError, match=r"ServerWithdraw\.wager_left: missing"):
        check(
            {"state": "none", "left": 0, "days": 21, "min": 100, "available": 0, "ask": False}
            | {"need_deposit": False},
            "ServerWithdraw",
        )


# ---- the real answers ----
class Fixed:
    """A star wheel that always stops on its first sector (100 stars: the history gets a row)."""

    def choices(self, population: list, weights: list[int]) -> list:
        return [population[0]]


async def test_state_fits_server_state(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker, prizes=PRIZES, tries=2)
    await give(sessionmaker, keys=1, stars=30)
    resp = await web.get("/api/state", headers=auth())
    assert resp.status == 200
    body = await resp.json()
    check(body, "ServerState")
    wheel = next(g for g in body["games"] if g["kind"] == "wheel")
    assert len(wheel["tiers"][0]["sectors"]) == len(PRIZES)  # the case the client's mocks copy


@pytest.mark.parametrize(("prizes", "shown"), [(((2, 1),), "cards"), (((1, 1),), "chests")])
async def test_a_wheel_play_and_the_last_play_fit_play(
    web: TestClient, sessionmaker: async_sessionmaker, prizes: tuple, shown: str
) -> None:
    """A deck of cards, and one video as three chests (always since 2026-12-20): each prize is
    fixed, a wheel of all eight gave the chests by chance."""
    game_id, tier_id = await open_game(sessionmaker, prizes=prizes, tries=2)
    last = await web.get("/api/plays/last", headers=auth())
    assert last.status == 200 and await last.json() is None  # the client's `Play | null`
    resp = await play(web, game_id, tier_id, request_id="next-contract-01", deck=True)
    assert resp.status == 200
    body = await resp.json()
    check(body, "Play")
    assert body["held"] is True and body[shown]  # the client's optional fields too
    last = await web.get("/api/plays/last", headers=auth())
    check(await last.json(), "Play")


async def test_a_won_discount_fits_server_offer(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The plate on the home and the «ЛИЧНАЯ СКИДКА» sheet read the play's and the state's `offer`."""
    body = await play_coupon(web, await coupon_game(sessionmaker, percent=25))
    check(body, "Play")
    state = await (await web.get("/api/state", headers=auth())).json()
    check(state, "ServerState")
    offer = state["offer"]
    assert (offer["percent"], offer["scope"]) == (25, "video") and 0 < offer["left"] <= 86400


async def test_the_newbies_bigger_discount_fits_server_offer(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """A coupon won with a bigger newbie's discount in hand: its window counts by the newbie's."""
    game_id = await coupon_game(sessionmaker, percent=25)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(PLAYER, None, "Анна", None)
        assert await personal_discount.grant(uow, PLAYER, utc_now(), SCENARIO) is not None
        await uow.commit()
    body = await play_coupon(web, game_id)
    check(body, "Play")
    assert body["discount"] == 25
    assert (body["offer"]["percent"], body["offer"]["video_stars"]) == (50, 80)


async def test_the_withdrawal_answers_fit_server_withdraw(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1, stars=600)
    opened = await web.post("/api/room/enter", headers=auth(), json={})
    assert (await opened.json())["opened_now"] is True
    check_answer(await opened.json(), "/api/room/enter")
    state = await (await web.get("/api/state", headers=auth())).json()
    check(state["withdraw"], "ServerWithdraw")
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=50, kind="topup", ref=1))
        session.add(StarMove(user_id=PLAYER, amount=-1200, kind="spin", ref=1))  # wagered 2×
        await session.execute(
            update(User).values(withdraw_started_at=utc_now() - timedelta(days=30))
        )
        await session.commit()
    taken = await web.post("/api/withdraw", headers=auth(), json={"request_id": "next-wd-000001"})
    body = await taken.json()
    assert taken.status == 200 and body["amount"] == 600
    check_answer(body, "/api/withdraw")


async def test_a_room_spin_and_the_history_fit_their_shapes(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    monkeypatch.setattr(room, "_RNG", Fixed())
    resp = await web.post("/api/room/spin", headers=auth(), json={"request_id": "next-spin-0001"})
    assert resp.status == 200
    check(await resp.json(), "RoomSpin")
    history = await (await web.get("/api/wallet/history", headers=auth())).json()
    assert set(history) == {"items", "next"} and history["items"]
    for item in history["items"]:
        check(item, "HistoryItem")


async def test_the_choice_for_a_deck_fits(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    resp = await choose(web, body["play_id"], [body["cards"][0]["id"]])
    assert resp.status == 200
    check_answer(await resp.json(), "/api/play/choose")


@pytest.mark.parametrize("actions", [("one", "rest"), ("one", "skip"), ("all",), ("sell",)])
async def test_the_choices_of_the_three_chests_fit_chest_answer(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    actions: tuple[str, ...],
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")  # «rest» is offered only with it
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await give(sessionmaker, tries=(0, 20))
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    check(body, "Play")
    assert "peeks" in body["chests"]
    for action in actions:
        resp = await pick(web, body["play_id"], action, 0 if action == "one" else None)
        assert resp.status == 200, await resp.text()
        check_answer(await resp.json(), "/api/play/chest")


@pytest.mark.parametrize("actions", [("one", "rest"), ("all",), ("skip",)])
async def test_the_choices_of_a_discounts_chests_fit_sale(
    web: TestClient, sessionmaker: async_sessionmaker, actions: tuple[str, ...]
) -> None:
    game_id, _ = await discount_game(sessionmaker)
    await give(sessionmaker, tries=(0, 20))
    body = await (await play(web, game_id, None, deck=True)).json()
    check(body, "Play")
    assert {"count", "peeks"} <= set(body["sale"])  # the page draws the chests from them
    for action in actions:
        choice = {"play_id": body["play_id"], "action": action, "price": body["sale"]["unit"]}
        choice |= {"chest": 1} if action == "one" else {}
        resp = await web.post("/api/play/sale", headers=auth(), json=choice)
        assert resp.status == 200, await resp.text()
        answer = await resp.json()
        check_answer(answer, "/api/play/sale")
        assert "tries" in answer  # the page's wallet is counted from it


async def test_a_taken_gift_fits(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("gift_super_videos", "2")
        uow.add(StarMove(user_id=PLAYER, amount=-1000, kind="spin", ref=1))
        await uow.commit()
    resp = await web.post("/api/gift", headers=auth(), json={"kind": "super"})
    assert resp.status == 200, await resp.text()
    body = await resp.json()
    assert [item["state"] for item in body["gifts"]["items"]] == ["taken"]
    check_answer(body, "/api/gift")


@pytest.mark.parametrize(
    ("path", "asked"),
    [
        ("/api/tries/buy", {"count": 5, "method": "stars"}),
        ("/api/wallet/topup", {"stars": 100, "method": "stars"}),
    ],
)
@pytest.mark.usefixtures("topup_on")
async def test_the_links_to_pay_fit(
    web: TestClient, sessionmaker: async_sessionmaker, path: str, asked: dict
) -> None:
    await open_game(sessionmaker)
    resp = await web.post(path, headers=auth(), json=asked)
    assert resp.status == 200, await resp.text()
    check_answer(await resp.json(), path)


# ---- the mocks of the page's tests ----
@pytest.mark.usefixtures("no_streak")
async def test_the_pages_tests_know_what_the_server_answers(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The case `stateBody()` and `playBody()` of tg.ts copy: a wheel, three videos won."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((3, 1),), tries=2)
    await give(sessionmaker, keys=1, stars=30)
    state = await (await web.get("/api/state", headers=auth())).json()
    won = await (await play(web, game_id, tier_id, deck=True)).json()
    real = kinds(state, "state") | kinds(won, "play")
    real |= await shapes_of_the_answers(web, sessionmaker)  # «Барабаны»: `reels`, `spin`
    if os.environ.get("UPDATE_SERVER_SHAPE"):
        MOCKED.write_text(json.dumps(real, indent=2) + "\n", encoding="utf-8", newline="\n")
    assert json.loads(MOCKED.read_text(encoding="utf-8")) == real
