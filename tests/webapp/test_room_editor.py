"""The owner's editor of the secret room's star wheel (/api/admin/room): who may use it, what it
checks, and that a save reaches the spins, the players' state and the packs they can buy."""

from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import room, wallet
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves

pytestmark = pytest.mark.usefixtures("new_game_on")

PATH = "/api/admin/room"
SHIPPED = [
    (100, 7630),
    (500, 40),
    (125, 760),
    (250, 100),
    (750, 60),
    (150, 900),
    (350, 160),
    (200, 350),
]
EDITED = [(1, 0), (2, 0), (3, 1), (4, 0), (5, 0), (6, 3), (7, 0), (8, 0)]


class Fixed:
    """A wheel that stops on the sector at `index` and records the weights it was given."""

    def __init__(self, index: int) -> None:
        self.index, self.weights = index, []

    def choices(self, population: list, weights: list[int]) -> list[Any]:
        self.weights = weights
        return [population[self.index]]


def _body(sectors=EDITED, price: int = 40, packs: Any = (10, 60, 2500)) -> dict[str, Any]:
    return {
        "sectors": [{"stars": s, "weight": w} for s, w in sectors],
        "spin_price": price,
        "packs": list(packs),
    }


async def _put(web: TestClient, body: dict, user: int = ADMIN):
    return await web.put(PATH, json=body, headers=auth(user))


async def test_the_owner_reads_the_shipped_wheel_with_chances(web: TestClient) -> None:
    resp = await web.get(PATH, headers=auth(ADMIN))
    body = await resp.json()
    assert resp.status == 200
    assert [(s["id"], s["stars"], s["weight"]) for s in body["sectors"]] == [
        (n, s, w) for n, (s, w) in enumerate(SHIPPED, start=1)
    ]
    assert body["sectors"][0]["chance"] == 76.3 and body["sectors"][4]["chance"] == 0.6
    assert round(sum(s["chance"] for s in body["sectors"])) == 100
    assert (body["spin_price"], body["packs"]) == (25, [50, 100, 250, 500])
    assert body["limits"] == {
        "sectors_min": 4,
        "sectors_max": 12,
        "stars_max": 100_000,
        "weight_max": 100_000,
        "price_max": 100_000,
        "pack_max": 10_000,
        "packs_max": 8,
        "withdraw_days_max": 365,
        "withdraw_min_max": 100_000,
    }


async def test_a_player_can_neither_read_nor_save_it(web: TestClient) -> None:
    assert (await web.get(PATH, headers=auth(PLAYER))).status == 403
    resp = await _put(web, _body(), PLAYER)
    assert resp.status == 403 and (await resp.json())["error"] == "forbidden"
    assert (await (await web.get(PATH, headers=auth(ADMIN))).json())["spin_price"] == 25


@pytest.mark.usefixtures("topup_on")
async def test_a_save_answers_the_wheel_and_the_players_see_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await _put(web, _body())
    saved = await resp.json()
    assert resp.status == 200
    assert [(s["id"], s["stars"], s["weight"]) for s in saved["sectors"]] == [
        (n, s, w) for n, (s, w) in enumerate(EDITED, start=1)
    ]
    assert [s["chance"] for s in saved["sectors"]] == [0, 0, 25, 0, 0, 75, 0, 0]
    assert (saved["spin_price"], saved["packs"]) == (40, [10, 60, 2500])
    assert await (await web.get(PATH, headers=auth(ADMIN))).json() == saved
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["room"]["prizes"] == [{"id": n, "stars": s} for n, (s, _) in enumerate(EDITED, 1)]
    assert state["spin_price"] == state["tries"]["price_stars"] == 40
    assert state["topup"] == {"packs": [10, 60, 2500], "min": 10, "max": 10_000}


async def test_a_save_without_a_price_leaves_the_live_price_alone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:  # changed meanwhile in the main editor
        await Uow(session).settings.set("game_try_price_stars", "33")
        await session.commit()
    wheel_only = {k: v for k, v in _body().items() if k != "spin_price"}
    saved = await (await _put(web, wheel_only)).json()
    assert saved["spin_price"] == 33 and saved["packs"] == [10, 60, 2500]
    assert (await (await _put(web, _body(price=40))).json())["spin_price"] == 40


async def test_a_spin_draws_from_the_edited_wheel_and_old_spins_keep_their_stars(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, keys=2)
    now = utc_now()
    monkeypatch.setattr(room, "utc_now", lambda: now)  # `withdraw.left` counts the seconds
    monkeypatch.setattr(room, "_RNG", Fixed(6))
    spin = {"request_id": "spin-req-0001"}
    before = await (await web.post("/api/room/spin", headers=auth(), json=spin)).json()
    assert (before["index"], before["stars"]) == (6, 350)
    assert (await _put(web, _body())).status == 200
    wheel = Fixed(5)
    monkeypatch.setattr(room, "_RNG", wheel)
    after = await (
        await web.post("/api/room/spin", headers=auth(), json={"request_id": "spin-req-0002"})
    ).json()
    assert wheel.weights == [w for _, w in EDITED]
    assert (after["prize_id"], after["index"], after["stars"]) == (6, 5, 6)
    assert await (await web.post("/api/room/spin", headers=auth(), json=spin)).json() == {
        **before,
        "keys": 0,
        "stars_balance": 356,
        "opened_now": False,
    }  # the replay of the old spin: its sector and stars as recorded
    assert await moves(sessionmaker) == [
        ("win", 350, before["spin_id"]),
        ("win", 6, after["spin_id"]),
    ]


BAD_BODIES = [
    {"sectors": [{"stars": 1, "weight": 1}] * 3, "spin_price": 25, "packs": [50]},
    {"sectors": [{"stars": 1, "weight": 1}] * 13, "spin_price": 25, "packs": [50]},
    {"sectors": [], "spin_price": 25, "packs": [50]},
    {"sectors": "8", "spin_price": 25, "packs": [50]},
    _body(sectors=[(-1, 1), *EDITED[1:]]),
    _body(sectors=[(1.5, 1), *EDITED[1:]]),
    _body(sectors=[(True, 1), *EDITED[1:]]),
    _body(sectors=[(100_001, 1), *EDITED[1:]]),
    _body(sectors=[(1, -1), *EDITED[1:]]),
    _body(sectors=[(1, "3"), *EDITED[1:]]),
    _body(sectors=[(s, 0) for s, _ in EDITED]),  # nothing could come out
    _body(price=0),
    _body(price=2.5),
    _body(price=100_001),
    _body(packs=[]),
    _body(packs=[100, 50]),
    _body(packs=[50, 50]),
    _body(packs=[0, 50]),
    _body(packs=[50, 10_001]),
    _body(packs=[50, "100"]),
    _body(packs=list(range(1, 10))),
    _body(packs="50,100"),
    _body() | {"packs": None},
    {"spin_price": 25, "packs": [50]},
    {"sectors": _body()["sectors"], "extra": 1},
    {**_body(), "extra": 1},
]


@pytest.mark.parametrize("body", BAD_BODIES)
async def test_a_bad_wheel_is_refused_and_nothing_changes(web: TestClient, body: dict) -> None:
    before = await (await web.get(PATH, headers=auth(ADMIN))).json()
    resp = await _put(web, body)
    answer = await resp.json()
    assert resp.status == 400 and answer["error"] == "notice" and answer["message"]
    assert await (await web.get(PATH, headers=auth(ADMIN))).json() == before


async def test_a_sector_id_must_be_its_place(web: TestClient) -> None:
    body = _body()
    body["sectors"][0]["id"] = 2
    assert (await _put(web, body)).status == 400
    body["sectors"] = [{"id": n, **s} for n, s in enumerate(_body()["sectors"], start=1)]
    assert (await _put(web, body)).status == 200


async def test_a_refusal_speaks_the_owners_language(web: TestClient) -> None:
    resp = await _put(web, _body(packs=[100, 50]))
    assert (await resp.json())["message"] == (
        "Пакеты звёзд: от 1 до 8 целых чисел от 1 до 10000, по возрастанию."
    )


@pytest.mark.usefixtures("topup_on")
async def test_the_edited_packs_can_be_bought_and_below_the_own_amount_only_they(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    assert (await _put(web, _body(packs=[5, 300]))).status == 200
    async with sessionmaker() as session:
        uow = Uow(session)
        assert (await wallet.quote(uow, 5)).stars == 5  # a pack under the own amount's bounds
        with pytest.raises(Notice):
            await wallet.quote(uow, 7)  # neither a pack nor in the bounds


def test_a_broken_packs_setting_reads_as_the_shipped_packs() -> None:
    assert wallet.packs_of("50,abc") == [50, 100, 250, 500]
    assert wallet.packs_of("10, 20") == [10, 20]


async def test_the_big_sectors_gate_is_read_and_saved_with_the_wheel(web: TestClient) -> None:
    shipped = await (await web.get(PATH, headers=auth(ADMIN))).json()
    assert (shipped["top_deposit"], shipped["free_cap"]) == (200, 200)
    saved = await (await _put(web, _body() | {"top_deposit": 500, "free_cap": 0})).json()
    assert (saved["top_deposit"], saved["free_cap"]) == (500, 0)
    assert (await _put(web, _body() | {"top_deposit": 500})).status == 400  # both or none
    refused = await _put(web, _body() | {"top_deposit": -1, "free_cap": 350})
    assert refused.status == 400 and "Порог пополнений" in (await refused.json())["message"]
    kept = await (await web.get(PATH, headers=auth(ADMIN))).json()
    assert (kept["top_deposit"], kept["free_cap"]) == (500, 0)


async def test_the_gifts_are_saved_together_and_checked(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        linked, bare = await uow.tariffs.add("Архив"), await uow.tariffs.add("Без ссылки")
        linked.url = "https://mega.nz/archive"
        await uow.commit()
        tariff, _ = linked.id, bare.id
    shipped = await (await web.get(PATH, headers=auth(ADMIN))).json()
    assert shipped["gift_tariffs"] == [{"id": tariff, "name": "Архив"}]
    keys = ("gift_super_stars", "gift_super_videos", "gift_full_stars", "gift_full_tariff")
    assert [shipped[key] for key in keys] == [1000, 50, 3000, 0]
    good = dict(zip(keys, (800, 40, 2500, tariff), strict=True))
    saved = await _put(web, _body() | good)
    assert saved.status == 200
    assert {key: (await saved.json())[key] for key in keys} == good
    for bad in ({keys[0]: 1}, good | {keys[1]: 0}, good | {keys[2]: -1}):
        assert (await _put(web, _body() | bad)).status == 400
    again = await _put(web, _body())  # a save without them leaves them alone
    assert {key: (await again.json())[key] for key in keys} == good


async def test_a_wheel_past_the_new_limit_does_not_stop_the_other_settings(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """A return of 69 % was fine before the big packs. It is judged when the save changes it: the
    withdrawal's days alone are not refused for it."""
    await open_game(sessionmaker, prizes=((1, 1), (0, 7)))  # 0.125 keys a play
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.set_sectors([(138, 1)] * 4)  # 17.25 of 25 stars back
        await uow.commit()
    same = {"sectors": [{"stars": 138, "weight": 1}] * 4, "spin_price": 25}
    days = {"withdraw_days": 14, "withdraw_min": 300}
    saved = await _put(web, same | days)
    assert saved.status == 200 and (await saved.json())["withdraw_days"] == 14
    for change in ({"spin_price": 24}, {"sectors": [{"stars": 137, "weight": 1}] * 4}):
        refused = await _put(web, same | change)
        assert refused.status == 400
        assert "Самый большой набор" in (await refused.json())["message"]
