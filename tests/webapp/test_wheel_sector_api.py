"""The new Mini App's wheel of up to 12 sectors: the state lists the tier's `sectors` (prizes that give the
same are one sector, its chance their sum), a play answers with the `sector` of what it won, and
the owner's editor keeps the pool within 12 different prizes (any number from 2 up is a wheel). The old `prizes` and
`params.segment` stay as they were."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePrize
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from tests.webapp.conftest import ADMIN, auth, open_game
from tests.webapp.contract_shapes import check

# (videos, weight): two «Пусто» and two «1 видео» among them.
POOL = ((0, 10), (1, 20), (2, 5), (1, 30), (0, 15), (3, 20))
SECTOR_OF = [0, 1, 2, 1, 0, 3]  # the sector of each prize of POOL
WHEEL_PRIZES = (0, 1, 1, 2, 2, 3, 5, 10, 0, 0)  # the test database's pool: 8 kinds, 10 prizes

pytestmark = pytest.mark.usefixtures("new_game_on")  # the sectors are the new game's


async def _wheel(web: TestClient) -> dict:
    state = await (await web.get("/api/state", headers=auth())).json()
    return next(g for g in state["games"] if g["kind"] == "wheel")["tiers"][0]


async def _only(maker: async_sessionmaker, prize_id: int) -> None:
    """A bought try draws only `prize_id` (the wheel the players see does not change)."""
    async with maker() as session:
        await session.execute(update(GamePrize).values(paid_weight=0))
        await session.execute(
            update(GamePrize).where(GamePrize.id == prize_id).values(paid_weight=1)
        )
        await session.commit()


async def _play(web: TestClient, game_id: int, request_id: str) -> dict:
    body = {"game_id": game_id, "tier_id": None, "request_id": request_id}
    played = await (await web.post("/api/play", headers=auth(), json=body)).json()
    again = await (await web.post("/api/play", headers=auth(), json=body)).json()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert again == played == last  # a replay has the same sector
    return played


async def test_the_state_merges_the_same_prizes_into_one_sector(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=POOL)
    tier = await _wheel(web)
    ids = [p["id"] for p in tier["prizes"]]
    total = sum(w for _, w in POOL)
    # the old list stays as it was: every drawable prize, in order, with its own chance
    assert [(p["videos"], p["chance"]) for p in tier["prizes"]] == [(v, w / total) for v, w in POOL]
    assert set(tier["prizes"][0]) == {
        "id", "videos", "tries", "discount", "coupon", "name", "price_cents", "chance", "rarity"
    }  # fmt: skip
    sectors = tier["sectors"]
    assert [s["index"] for s in sectors] == [0, 1, 2, 3]
    assert [s["prize_ids"] for s in sectors] == [
        [ids[0], ids[4]],
        [ids[1], ids[3]],
        [ids[2]],
        [ids[5]],
    ]
    assert [(s["videos"], s["tries"], s["discount"]) for s in sectors] == [
        (0, 0, 0),
        (1, 0, 0),
        (2, 0, 0),
        (3, 0, 0),
    ]
    assert [s["chance"] for s in sectors] == [25 / total, 50 / total, 5 / total, 20 / total]
    assert [s["name"] for s in sectors] == ["Пусто", "1 видео", "2 видео", "3 видео"]
    assert [s["price_cents"] for s in sectors] == [0, 100, 200, 300]
    first = {p["id"]: p for p in tier["prizes"]}
    assert [s["rarity"] for s in sectors] == [first[s["prize_ids"][0]]["rarity"] for s in sectors]


async def test_a_prize_the_archive_cannot_pay_keeps_its_sector_at_chance_zero(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=POOL, links=2)
    tier = await _wheel(web)
    assert [p["videos"] for p in tier["prizes"]] == [0, 1, 2, 1, 0]  # 3 videos is hidden
    assert [s["videos"] for s in tier["sectors"]] == [0, 1, 2, 3]
    assert tier["sectors"][3]["chance"] == 0
    assert round(sum(s["chance"] for s in tier["sectors"]), 9) == 1


async def test_every_play_answers_with_the_sector_of_the_prize_it_drew(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 0.0)
    game_id, _ = await open_game(sessionmaker, prizes=POOL, tries=len(POOL))
    tier = await _wheel(web)
    ids, sectors = [p["id"] for p in tier["prizes"]], tier["sectors"]
    free = await _play(web, game_id, "req-sector-free")  # the day's free try, by the weights
    assert free["sector"] == SECTOR_OF[free["params"]["segment"]]
    for at, prize_id in enumerate(ids):  # then a bought try that can only draw `prize_id`
        await _only(sessionmaker, prize_id)
        played = await _play(web, game_id, f"req-sector-{at}")
        assert played["prize_id"] == prize_id
        assert played["params"] == {"segment": at}  # the old wheel's index, unchanged
        assert played["sector"] == SECTOR_OF[at]
        assert prize_id in sectors[played["sector"]]["prize_ids"]
        assert (await _wheel(web))["sectors"] == sectors


async def test_other_games_have_no_sector(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, _ = await open_game(sessionmaker, kind="dice", prizes=POOL)
    body = {"game_id": game_id, "tier_id": None, "request_id": "req-dice-01"}
    played = await (await web.post("/api/play", headers=auth(), json=body)).json()
    check(played, "Play")
    assert played["sector"] is None and "dice" in played["params"]


async def _send(web: TestClient, method: str, path: str, body: dict, status: int = 200) -> dict:
    resp = await web.request(method, path, json=body, headers=auth(ADMIN))
    assert resp.status == status, await resp.text()
    return await resp.json()


FOUR_MORE = ({"videos": 8}, {"videos": 9}, {"videos": 0, "discount": 25}, {"videos": 0, "tries": 2})
EIGHT_KINDS = tuple((v, 5) for v in (0, 1, 1, 2, 3, 4, 5, 6, 7))  # 8 kinds, «1 видео» twice


async def test_the_editor_takes_twelve_kinds_refuses_a_thirteenth_and_takes_a_duplicate(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=EIGHT_KINDS)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("game_try_price_stars", "1000")  # isolate 12-sector check from RTP
        await uow.commit()
    editor = await (await web.get("/api/admin/editor", headers=auth(ADMIN))).json()
    pool = editor["pool"]
    assert len((await _wheel(web))["sectors"]) == 8
    assert editor["sectors_over"] == pool["sectors_over"] == 0 and pool["sectors_max"] == 12
    for kind in FOUR_MORE:  # the 9th..12th kinds
        await _send(web, "POST", "/api/admin/prizes", {**kind, "weight": 5})
    wheel = await _wheel(web)
    assert [s["index"] for s in wheel["sectors"]] == list(range(12))
    for thirteenth in ({"videos": 10}, {"videos": 0, "discount": 50}, {"videos": 0, "tries": 4}):
        refused = await _send(web, "POST", "/api/admin/prizes", {**thirteenth, "weight": 5}, 400)
        assert "12 секторов" in refused["message"]
    one_video = pool["prizes"][1]
    refused = await _send(web, "PATCH", f"/api/admin/prizes/{one_video['id']}", {"videos": 10}, 400)
    assert "12 секторов" in refused["message"]
    assert len((await _wheel(web))["sectors"]) == 12  # nothing was written
    added = await _send(web, "POST", "/api/admin/prizes", {"videos": 5, "weight": 5})
    assert [p["videos"] for p in added["pool"]["prizes"]][-1] == 5
    # the second «1 видео» may become anything the wheel already has, its weight may change
    edited = await _send(
        web, "PATCH", f"/api/admin/prizes/{one_video['id']}", {"videos": 3, "weight": 7}
    )
    assert (edited["pool"]["prizes"][1]["videos"], edited["pool"]["sectors_over"]) == (3, 0)


async def test_an_oversized_pool_is_counted_kept_and_may_only_shrink(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:  # an old database: two more kinds than the wheel has
        uow = Uow(session)
        tier = await uow.games.main_tier()
        for discount in (10, 25, 50):
            await uow.games.add_prize(tier.id, 0, 5, discount_pct=discount)
        await uow.games.add_prize(tier.id, 0, 5, tries_count=2)  # ×1 and ×3 are there already
        for videos in (4, 6):
            await uow.games.add_prize(tier.id, videos, 5, paid_weight=0)
        await uow.commit()
    editor = await (await web.get("/api/admin/editor", headers=auth(ADMIN))).json()
    prizes = editor["pool"]["prizes"]
    assert editor["sectors_over"] == editor["pool"]["sectors_over"] == 2
    assert len(prizes) == len(WHEEL_PRIZES) + 6  # nothing is deleted or rewritten
    ten = prizes[7]
    assert ten["videos"] == 10
    # a weight is still editable, and a kind may change while the count does not grow
    await _send(web, "PATCH", f"/api/admin/prizes/{ten['id']}", {"weight": 2})
    swapped = await _send(web, "PATCH", f"/api/admin/prizes/{ten['id']}", {"videos": 7})
    assert swapped["pool"]["sectors_over"] == 2
    one_video = prizes[1]  # one of two: changing it to a new kind would add a sector
    await _send(web, "PATCH", f"/api/admin/prizes/{one_video['id']}", {"videos": 11}, 400)
    await _send(web, "POST", "/api/admin/prizes", {"videos": 11, "weight": 5}, 400)
    await _send(web, "POST", "/api/admin/prizes", {"videos": 0, "discount": 25, "weight": 5})
    # turning the 7 videos into 5 (already there) trims one kind
    trimmed = await _send(web, "PATCH", f"/api/admin/prizes/{ten['id']}", {"videos": 5})
    assert trimmed["pool"]["sectors_over"] == 1


@pytest.mark.parametrize(
    ("pool", "kinds"),
    [
        (((0, 5), (1, 5), (2, 5), (3, 5)), 4),
        (((0, 5), (1, 5), (1, 5), (2, 5), (0, 5)), 3),
        (((0, 5), (1, 5)), 2),
    ],
)
async def test_a_wheel_of_fewer_than_eight_sectors_is_sent_as_it_is(
    web: TestClient, sessionmaker: async_sessionmaker, pool: tuple, kinds: int
) -> None:
    """One sector per different prize, never padded (the pool keeps at least 2 prizes,
    editor.MIN_SECTORS: below the owner's 4 the wheel is as short as the pool)."""
    await open_game(sessionmaker, prizes=pool)
    sectors = (await _wheel(web))["sectors"]
    assert [s["index"] for s in sectors] == list(range(kinds))
    assert round(sum(s["chance"] for s in sectors), 3) == 1
