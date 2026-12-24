"""The economy's analytics events (shop_bot/analytics.py): what a play gave, every change of the game stars, the
room's spins and the deck's choice; each once, after its commit, under the player's anonymous ID."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.anon import anon_id
from shop_bot.repos.uow import Uow
from shop_bot.services.games import room
from tests.analytics_capture import SALT, Recorder
from tests.unit.promo_fakes import add_user
from tests.webapp.chest_helpers import pick, to_the_video
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import choose, give, play

pytestmark = pytest.mark.usefixtures("new_game_on")


def _of(events: Recorder, name: str) -> list[dict]:
    return [e["properties"] for e in events.events if e["event"] == name]


class Fixed:
    """The room's wheel stopping on the sector at `index` (350 stars at 5, 100 at 0: no empty sector)."""

    def __init__(self, index: int) -> None:
        self.index = index

    def choices(self, population: tuple, weights: list[int]) -> list[tuple[int, int, int]]:
        return [population[self.index]]


async def test_a_play_says_what_it_gave_once(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    for _ in range(2):  # the same request again is a replay: nothing new happened
        assert (await play(web, game_id, tier_id)).status == 200
    assert _of(analytics_events, "prize_won") == [
        {
            "game": "wheel",
            "prize": "video",
            "videos": 2,
            "tries": 0,
            "discount": 0,
            "free": True,
            "held": False,
        }
    ]
    assert {e["distinct_id"] for e in analytics_events.events} == {anon_id(SALT, PLAYER)}


async def test_a_paid_spin_of_the_room_is_a_key_and_a_win(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    analytics_events: Recorder,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2)
    monkeypatch.setattr(room, "_RNG", Fixed(6))
    body = {"request_id": "spin-req-0001"}
    assert (await web.post("/api/room/spin", headers=auth(), json=body)).status == 200
    monkeypatch.setattr(room, "_RNG", Fixed(0))
    body = {"request_id": "spin-req-0002"}
    assert (await web.post("/api/room/spin", headers=auth(), json=body)).status == 200
    assert _of(analytics_events, "room_spin") == [{"stars": 350}, {"stars": 100}]
    assert _of(analytics_events, "stars_move") == [
        {"kind": "win", "amount": 350},
        {"kind": "win", "amount": 100},
    ]


async def test_a_deck_says_what_was_kept_and_sold(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((3, 1),))
    deck = await (await play(web, game_id, tier_id, deck=True)).json()
    sold = deck["cards"][0]["id"]
    for _ in range(2):  # a second answer changes nothing
        assert (await choose(web, deck["play_id"], [sold])).status == 200
    assert _of(analytics_events, "deck_choice") == [{"kept": 2, "sold": 1, "late": False}]
    assert _of(analytics_events, "prize_won")[0]["held"] is True


async def test_a_star_move_is_sent_only_once_committed(
    sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    async with sessionmaker() as session:
        await add_user(Uow(session), PLAYER)
        await Uow(session).commit()
    await give(sessionmaker, stars=30, out=0)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.wallet.change(PLAYER, -10, "spin") is not None
        await uow.rollback()
        assert await uow.wallet.change(PLAYER, -100, "spin") is None  # too few stars: no move
        assert await uow.wallet.change(PLAYER, -10, "spin") is not None
        assert analytics_events.events == []
        await uow.commit()
    assert _of(analytics_events, "stars_move") == [{"kind": "spin", "amount": -10}]


async def test_the_chests_say_what_the_newbie_chose(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    body = await to_the_video(web, sessionmaker)
    for _ in range(2):  # a repeat changes nothing
        assert (await pick(web, body["play_id"], "sell")).status == 200
    said = {"outcome": "sell", "kept": 0, "sold": 1, "paid_tries": 0}
    assert _of(analytics_events, "chests_choice") == [said]
    assert _of(analytics_events, "deck_choice") == []


async def test_an_admin_play_counts_as_his_stars_do(
    web: TestClient, sessionmaker: async_sessionmaker, analytics_events: Recorder
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    assert (await play(web, game_id, tier_id, user_id=ADMIN)).status == 200
    assert [e["prize"] for e in _of(analytics_events, "prize_won")] == ["video"]
