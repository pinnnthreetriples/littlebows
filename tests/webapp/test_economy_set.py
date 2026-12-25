"""«Набор целиком» (/api/admin/set, services/games/economy_set.py): one request changes exactly the
numbers of a set, a refused one changes nothing, only the final combination is judged, and the
numbers that were there come back the same way. All the numbers here are invented."""

import asyncio
import copy
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Setting
from shop_bot.repos.uow import Uow
from shop_bot.services.games.new_game import SWITCH
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.test_admin import _error, _send

PATH, EDITOR, ROOM = "/api/admin/set", "/api/admin/editor", "/api/admin/room"
HELPER = 9002  # an admin who is not the main one
KIND = ("videos", "tries", "discount")
OWN = {"room_top_deposit", "room_free_cap", "game_week_video_cap"}
OWN |= {"first_paid_plays", "first_paid_boost_pct", "economy_set_before"}


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, webapp_url="https://games.test", admin_ids=(ADMIN, HELPER)
    )


def _prize(videos: int, tries: int, discount: int, weight: int, paid: int) -> dict[str, int]:
    given = dict(zip(KIND, (videos, tries, discount), strict=True))
    return given | {"weight": weight, "paid_weight": paid}


def _set(stars: int, video: int, **over: Any) -> dict[str, Any]:
    """A room of `stars` on average; `video`: how many of 1000 bought plays win the video."""
    return {
        "sectors": [{"stars": stars, "weight": n} for n in (7, 5, 3, 1)],
        "top_deposit": 333,
        "free_cap": 44,
        # not in the wheel's order: a prize is found by what it gives
        "prizes": [_prize(1, 0, 0, 9, video), _prize(0, 0, 0, 71, 1000 - video)]
        + [_prize(0, 0, 15, 11, 0), _prize(0, 1, 0, 8, 0)],
        "week_video_cap": 6,
        "first_plays": 4,
        "first_boost": 150,
    } | over


@pytest.fixture(autouse=True)
async def wheel(sessionmaker: async_sessionmaker) -> None:
    """«Пусто», 1 видео, +1 попытка and «Скидка 15 %»: 3 % of the bought plays win a key, a key
    is worth 100 stars, a play costs 25: 12 % come back."""
    await open_game(sessionmaker, prizes=((0, 60), (1, 5)))
    async with sessionmaker() as session:
        uow = Uow(session)
        tier = await uow.games.main_tier()
        await uow.games.add_prize(tier.id, 0, 25, tries_count=1)
        await uow.games.add_prize(tier.id, 0, 10, discount_pct=15)
        for prize in await uow.games.prizes(tier.id):
            prize.paid_weight = 30 if prize.videos_count else 970 if prize.empty else 0
        for sector in await uow.wallet.sectors():
            sector.stars, sector.weight = 100, 1
        await uow.settings.set("game_try_price_stars", "25")
        await uow.commit()


async def _now(web: TestClient) -> dict[str, Any]:
    return await _send(web, "GET", PATH)


async def _settings(maker: async_sessionmaker) -> dict[str, str]:
    async with maker() as session:
        return {r.key: r.value for r in await session.scalars(select(Setting))}


def _by_kind(prizes: list[dict[str, Any]]) -> dict[tuple[int, ...], tuple[int, int]]:
    return {tuple(p[k] for k in KIND): (p["weight"], p["paid_weight"]) for p in prizes}


async def test_a_set_changes_exactly_its_numbers(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    pool, room = (await _send(web, "GET", EDITOR))["pool"], await _send(web, "GET", ROOM)
    first, stored = await _now(web), await _settings(sessionmaker)
    assert first["before"] is None
    new = _set(100, 100)
    saved = await _send(web, "PUT", PATH, new)
    assert saved == await _now(web) and saved["before"] == first["set"]
    assert _by_kind(saved["set"].pop("prizes")) == _by_kind(new.pop("prizes"))
    assert saved["set"] == new
    # the wheel: the same prizes in the same places, only the weights are others
    after = (await _send(web, "GET", EDITOR))["pool"]["prizes"]
    same = ("id", *KIND, "coupon", "title", "name", "active")
    assert [[p[k] for k in same] for p in after] == [[p[k] for k in same] for p in pool["prizes"]]
    # the room: its sectors and its gate; the prices, the packs, the withdrawal and the gifts stay
    room_after = await _send(web, "GET", ROOM)
    changed = {key for key in room if room[key] != room_after[key]}
    assert changed == {"sectors", "top_deposit", "free_cap"}
    now = await _settings(sessionmaker)
    assert {key for key in now if now[key] != stored.get(key)} <= OWN


async def test_the_numbers_before_come_back_exactly(web: TestClient) -> None:
    first = (await _now(web))["set"]
    await _send(web, "PUT", PATH, _set(100, 100))
    await _send(web, "PUT", PATH, _set(100, 100))  # sent twice: the way back is still the first
    saved = await _now(web)
    assert saved["before"] == first
    back = await _send(web, "PUT", PATH, saved["before"])
    assert back == {"set": first, "before": saved["set"]}


def _bad(change: Any) -> dict[str, Any]:
    body = copy.deepcopy(_set(100, 100))
    change(body)
    return body


BAD = [
    (lambda b: b.pop("free_cap"), "чего-то не хватает"),
    (lambda b: b.update(spin_price=30), "есть лишнее"),
    (lambda b: b["prizes"][0].pop("tries"), "чего-то не хватает"),
    (lambda b: b["prizes"][0].update(title="Клад"), "есть лишнее"),
    (lambda b: b.update(prizes="4"), "чего-то не хватает"),
    (lambda b: b.update(prizes=[1]), "чего-то не хватает"),
    (lambda b: b.update(sectors=b["sectors"][:3]), "секторов"),
    (lambda b: b["sectors"][0].update(stars=-1), "Звёзды сектора"),
    (lambda b: b["sectors"][0].update(weight=1.5), "Вес сектора"),
    (lambda b: [s.update(weight=0) for s in b["sectors"]], "Сумма весов"),
    (lambda b: b.update(top_deposit=-1), "Порог пополнений"),
    (lambda b: b.update(week_video_cap=10_001), "Видео в неделю"),
    (lambda b: b.update(first_plays=11), "Первых купленных"),
    (lambda b: b.update(first_boost=99), "Насколько чаще"),
    (lambda b: b["prizes"][0].update(weight=0), "«1 видео», вес"),
    (lambda b: b["prizes"][0].update(paid_weight=1001), "«1 видео», вес за купленную"),
    (lambda b: b["prizes"][0].update(weight=True), "«1 видео», вес"),
    (lambda b: b["prizes"].pop(0), "Нет в наборе: 1 видео."),
    (lambda b: b["prizes"].append(_prize(5, 0, 0, 1, 1)), "Нет на колесе: 5 видео."),
    (lambda b: b["prizes"][0].update(videos=2), "Нет в наборе: 1 видео. Нет на колесе: 2 видео."),
    (lambda b: b["prizes"].append(_prize(1, 0, 0, 1, 1)), "«1 видео» есть дважды"),
    # every bought play wins one more play
    (lambda b: (b["prizes"][0].update(paid_weight=0), b["prizes"][3].update(paid_weight=1000),
                b["prizes"][1].update(paid_weight=0)), "бесконечный цикл"),
]  # fmt: skip


@pytest.mark.parametrize(("change", "words"), BAD)
async def test_a_refused_set_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, change: Any, words: str
) -> None:
    before, stored = await _now(web), await _settings(sessionmaker)
    assert words in await _error(web, "PUT", PATH, _bad(change))
    assert await _now(web) == before and await _settings(sessionmaker) == stored
    assert await journal(sessionmaker) == []


async def test_a_wheel_with_a_prize_twice_takes_no_set(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.games.add_prize((await uow.games.main_tier()).id, 1, 3)
        await uow.commit()
    before = await _now(web)
    assert "«1 видео» есть дважды" in await _error(web, "PUT", PATH, _set(100, 100))
    assert await _now(web) == before


@pytest.mark.parametrize("switch", ["0", "1"])
async def test_only_the_final_combination_is_judged(
    web: TestClient, sessionmaker: async_sessionmaker, switch: str
) -> None:
    """At 25 stars a play: 10 % × 100 give 40 % back; 40 % × 100 or 10 % × 400 give 160 %."""
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, switch)  # the game is closed, then open
        await session.commit()
    await _send(web, "PUT", PATH, _set(100, 100))
    # the new wheel over the old room, or the new room over the old wheel, would lose money
    await _send(web, "PUT", PATH, _set(20, 400))
    await _send(web, "PUT", PATH, _set(400, 10))
    await _send(web, "PUT", PATH, _set(20, 400))
    good = await _now(web)
    for stars, video in ((400, 400), (400, 100), (100, 400)):
        assert "превышает лимит" in await _error(web, "PUT", PATH, _set(stars, video))
    assert await _now(web) == good


async def test_the_first_plays_boost_is_judged_too(web: TestClient) -> None:
    """15 % x 100 stars at 18 a play, the lowest price, give 83 % back; with the video 3 times as
    often, 192 %."""
    before = await _now(web)
    said = await _error(web, "PUT", PATH, _set(100, 150, first_plays=1, first_boost=300))
    assert said.startswith("Щедрые первые купленные попытки. ") and "192.3%" in said
    assert await _now(web) == before
    await _send(web, "PUT", PATH, _set(100, 150, first_plays=0, first_boost=300))  # it is off


async def test_two_sets_at_once_never_mix(web: TestClient) -> None:
    """One changes only the room, the other all of it. Each is fine alone; the dear room of the one
    with the kind wheel of the other gives 640 % back, and no check would have seen it."""
    dear_room, kind_wheel = _set(400, 10), _set(20, 400)
    for pair in ((dear_room, kind_wheel), (kind_wheel, dear_room)) * 4:
        await _send(web, "PUT", PATH, _set(100, 10))
        await asyncio.gather(*(_send(web, "PUT", PATH, one) for one in pair))
        now = (await _now(web))["set"]
        whole = [(one["sectors"], _by_kind(one["prizes"])) for one in pair]
        assert (now["sectors"], _by_kind(now["prizes"])) in whole


async def test_a_player_gets_nothing_and_any_admin_leaves_his_rows(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    before = await _now(web)
    for method in ("GET", "PUT"):
        resp = await web.request(method, PATH, json=_set(100, 100), headers=auth(PLAYER))
        assert resp.status == 403 and (await resp.json())["error"] == "forbidden"
    assert await _now(web) == before and await journal(sessionmaker) == []
    resp = await web.put(PATH, json=_set(100, 100), headers=auth(HELPER))
    assert resp.status == 200
    rows = await journal(sessionmaker)
    assert {row[0] for row in rows} == {HELPER}
    assert [row[1] for row in rows].count("prize_edit") == 4
    assert any(row[1] == "wheel" and "100 (7)" in row[4] for row in rows)
    assert (HELPER, "setting", "Первых попыток с повышенным шансом", "0", "4") in rows
    assert not any("economy_set" in str(row) for row in rows)
