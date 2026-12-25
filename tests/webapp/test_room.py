"""The secret room: the star wheel a key pays for, and what the state tells about it."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import RoomSpin, StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games import room
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")


FULL = [7630, 40, 760, 100, 60, 900, 160, 350]
SMALL = [7630, 0, 760, 0, 0, 900, 0, 350]  # only the sectors of 200 stars and less


class Fixed:
    """A wheel that always stops on the sector at `index`. `weights`: what it must be drawn with
    (a player who bought no stars does not draw the 750-star sector)."""

    def __init__(self, index: int, weights: list[int] | None = None) -> None:
        self.index, self.weights = index, weights or SMALL

    def choices(self, population: tuple, weights: list[int]) -> list[tuple[int, int, int]]:
        assert weights == self.weights
        return [population[self.index]]


async def _spin(web: TestClient, request_id: str = "spin-req-0001", user_id: int = PLAYER):
    return await web.post("/api/room/spin", headers=auth(user_id), json={"request_id": request_id})


async def test_the_wheel_is_the_agreed_table(sessionmaker: async_sessionmaker) -> None:
    """A new base is seeded with the 100..750 star wheel (the migrations zb7roomtop and zb8room8
    make an older one the same, tests/unit/test_room_top_migration.py)."""
    async with sessionmaker() as session:
        sectors = await room.wheel(Uow(session))
    assert sectors == [
        (1, 100, 7630),
        (2, 500, 40),
        (3, 125, 760),
        (4, 250, 100),
        (5, 750, 60),
        (6, 150, 900),
        (7, 350, 160),
        (8, 200, 350),
    ]


async def test_the_state_tells_the_keys_the_stars_and_the_wheel(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2, stars=70)
    body = await (await web.get("/api/state", headers=auth())).json()
    assert (body["keys"], body["stars"], body["won_total"]) == (2, 70, 0)
    assert body["room"] == {
        "prizes": [
            {"id": i, "stars": s}
            for i, s in zip(range(1, 9), (100, 500, 125, 250, 750, 150, 350, 200), strict=True)
        ]
    }
    assert body["spin_price"] == body["tries"]["price_stars"] == 25
    assert body["topup"] is None  # closed: the stars are only won and taken out
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_topup_enabled", "1")
        await session.commit()
    body = await (await web.get("/api/state", headers=auth())).json()
    assert body["topup"] == {"packs": [50, 100, 250, 500], "min": 10, "max": 10_000}


async def test_a_spin_without_a_key_is_a_no_keys_answer(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await _spin(web)
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "no_keys" and body["message"]
    async with sessionmaker() as session:
        assert await session.scalar(select(func.count()).select_from(RoomSpin)) == 0


async def test_a_spin_costs_a_key_and_pays_the_stars_into_the_wallet(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2, stars=10)
    monkeypatch.setattr(room, "_RNG", Fixed(6))
    resp = await _spin(web)
    body = await resp.json()
    assert resp.status == 200
    assert (body["prize_id"], body["index"], body["stars"]) == (7, 6, 350)
    assert (body["keys"], body["stars_balance"]) == (1, 360)
    assert await moves(sessionmaker) == [("win", 350, body["spin_id"])]
    state = await (await web.get("/api/state", headers=auth())).json()
    assert (state["keys"], state["stars"], state["won_total"]) == (1, 360, 350)


async def _bought(maker: async_sessionmaker, stars: int, **invoice: str) -> None:
    """A delivered invoice of `stars` Stars: by default stars paid for tries."""
    fields = {"kind": "game_tries", "method": "stars", "status": "delivered"} | invoice
    async with maker() as session:
        session.add(Invoice(user_id=PLAYER, cents=0, stars=stars, **fields))
        session.add(StarMove(user_id=PLAYER, amount=500, kind="win"))  # won stars never count
        await session.commit()


@pytest.mark.parametrize(("bought", "weights"), [(0, SMALL), (180, SMALL), (200, FULL)])
async def test_the_big_sector_is_for_those_who_paid_enough_stars(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    bought: int,
    weights: list[int],
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    await _bought(sessionmaker, bought)
    monkeypatch.setattr(room, "_RNG", Fixed(0, weights))
    assert (await _spin(web)).status == 200


@pytest.mark.parametrize("off", ["room_top_deposit", "room_free_cap"])
async def test_a_zero_in_either_number_opens_every_sector(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, off: str
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    async with sessionmaker() as session:
        await Uow(session).settings.set(off, "0")
        await session.commit()
    monkeypatch.setattr(room, "_RNG", Fixed(0, FULL))
    assert (await _spin(web)).status == 200


async def test_a_sector_of_no_stars_writes_no_ledger_row(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).wallet.set_sectors([(10, 1), (0, 3), (5, 2), (2, 4)])
        await session.commit()
    await give(sessionmaker, keys=1)

    class Zero:
        def choices(self, population: tuple, weights: list[int]) -> list[tuple[int, int, int]]:
            assert weights == [1, 3, 2, 4]
            return [population[1]]

    monkeypatch.setattr(room, "_RNG", Zero())
    body = await (await _spin(web)).json()
    assert (body["index"], body["stars"], body["keys"], body["stars_balance"]) == (1, 0, 0, 0)
    assert await moves(sessionmaker) == []


async def test_a_repeated_request_is_the_same_spin_and_costs_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2)
    monkeypatch.setattr(room, "_RNG", Fixed(6))
    first = await (await _spin(web)).json()
    monkeypatch.setattr(room, "_RNG", Fixed(0))  # a replay never draws again
    again = await (await _spin(web)).json()
    assert again == {**first, "opened_now": False}  # the window began with the first answer
    user = await user_row(sessionmaker)
    assert (user.game_keys, user.game_stars) == (1, 350)
    assert len(await moves(sessionmaker)) == 1


async def test_a_request_id_of_another_player_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    assert (await _spin(web)).status == 200
    resp = await _spin(web, user_id=PLAYER + 1)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


@pytest.mark.parametrize(
    "body", [{}, {"request_id": 5}, {"request_id": "short"}, {"request_id": "x" * 65}]
)
async def test_a_malformed_spin_is_a_notice(web: TestClient, body: dict) -> None:
    resp = await web.post("/api/room/spin", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


async def test_spins_are_throttled_but_a_replay_is_not(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=3)
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    assert (await _spin(web, "spin-req-0001")).status == 200
    assert (await _spin(web, "spin-req-0001")).status == 200  # a replay
    resp = await _spin(web, "spin-req-0002")
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert (await user_row(sessionmaker)).game_keys == 2


@pytest.mark.parametrize(
    "invoice",
    [{"status": "refunded"}, {"method": "promo"}, {"status": "pending"}],
)
async def test_refunded_unpaid_and_promo_purchases_do_not_open_it(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    invoice: dict[str, str],
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    await _bought(sessionmaker, 300, **invoice)
    monkeypatch.setattr(room, "_RNG", Fixed(0, SMALL))
    assert (await _spin(web)).status == 200


async def test_videos_and_a_topup_paid_count_together(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=1)
    await _bought(sessionmaker, 120, kind="videos")
    await _bought(sessionmaker, 80, kind="stars_topup", method="cryptobot")
    monkeypatch.setattr(room, "_RNG", Fixed(0, FULL))
    assert (await _spin(web)).status == 200


async def test_a_spin_starts_the_window_its_entry_did_not(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The entry's own request was lost on the way: the key is gone with this spin, so the days begin here."""
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2)
    monkeypatch.setattr(room, "_RNG", Fixed(6))
    first = await (await _spin(web)).json()
    assert first["opened_now"] is True and first["withdraw"]["state"] == "run"
    throttle.reset()
    second = await (await _spin(web, "spin-req-0002")).json()
    assert second["opened_now"] is False and second["withdraw"]["state"] == "run"
