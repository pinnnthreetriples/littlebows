"""The owner's page «БАРАБАНЫ» (/api/admin/reels, webapp/admin_reels.py): what it shows, who may
change it, and that a save writes all of it or nothing."""

import asyncio
from datetime import timedelta
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.lifetime import utc_now
from shop_bot.services.seed_reels import PRIZES
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.reels_setup import past
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.test_admin import _error, _send

PATH = "/api/admin/reels"
CHECK, SPINS, REPORT = f"{PATH}/check", f"{PATH}/spins", f"{PATH}/report"
HELPER = 9002  # an admin who is not the main one
MAIN_ONLY = "Барабаны меняет только главный админ."
GEARS, PCT = "reels_gears_enabled", "reels_fund_pct"


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, webapp_url="https://games.test", admin_ids=(ADMIN, HELPER)
    )


def _draft(shown: dict[str, Any], **settings: Any) -> dict[str, Any]:
    """The page's body for the table as it is shown."""
    prizes = [
        {key: prize[key] for key in ("id", "free", "bought")}
        for prize in shown["prizes"]
        if prize["kind"] != "empty"
    ]
    return {"prizes": prizes, "settings": settings}


def _of(body: dict[str, Any], shown: dict[str, Any], kind: str, amount: int) -> dict[str, int]:
    """The line of a draft for this prize."""
    key = next(p["id"] for p in shown["prizes"] if (p["kind"], p["amount"]) == (kind, amount))
    return next(row for row in body["prizes"] if row["id"] == key)


async def _play(maker: async_sessionmaker, times: int = 1, **spun: Any) -> int:
    """`times` spins of the player an hour ago; the last one's play."""
    async with maker() as session:
        uow = Uow(session)
        user_id = spun.setdefault("user_id", PLAYER)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id, first_name="Анна\nСергеевна"))
            await uow.commit()
        made = [
            await past(uow, **({"at": utc_now() - timedelta(hours=1)} | spun)) for _ in range(times)
        ]
        return made[-1].play_id


async def test_the_page_shows_the_table_and_what_it_gives(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    assert shown["units"] == 100_000 and len(shown["prizes"]) == len(PRIZES)
    first = {"id": shown["prizes"][1]["id"], "kind": "stars", "amount": 5}
    line = {"symbol": "🐴 Лошадь", "length": 3, "rows": 1, "free": 13_000, "bought": 13_000}
    assert shown["prizes"][1] == first | line
    assert shown["prizes"][0]["kind"] == "empty" and shown["prizes"][0]["symbol"] is None
    for side in ("free", "bought"):
        assert sum(prize[side] for prize in shown["prizes"]) == shown["units"]
    assert shown["settings"] == {
        "reels_enabled": False,
        "reels_gears_enabled": True,
        "reels_week_stars_cap": 100,
        "reels_week_video_cap": 3,
        "reels_day_tries_cap": 3,
        "reels_big_stars": 500,
        "reels_fund_pct": 50,
    }
    assert shown["ranges"]["reels_fund_pct"] == [0, 100]
    assert shown["terms"] == {"price": 25, "cents": 50, "key_stars": pytest.approx(120.9)}
    sides, limits = shown["verdict"]["sides"], {"free": 0.25, "bought": 0.85}
    for side, back, most in (("bought", 0.4309, 0.4422), ("free", 0.1337, 0.1422)):
        assert (sides[side]["limit"], sides[side]["over"]) == (limits[side], False)
        assert (sides[side]["back"], sides[side]["most"]) == pytest.approx((back, most), abs=1e-4)
    assert sides["free"]["hit"] == pytest.approx(0.462)
    assert shown["verdict"]["refusal"] is None and shown["verdict"]["never"] == {}
    assert shown["fund"] == 0 and shown["main_admin"] is True
    assert shown["week"] == {"free": 0, "bought": 0, "income": 0, "given": 0}


async def test_a_save_answers_with_what_is_saved_and_tells_the_journal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{SWITCH: True, GEARS: True, PCT: 40})
    row = _of(body, shown, "stars", 50)
    was = dict(row)
    row["free"] += 500
    said = await _send(web, "POST", CHECK, body)
    assert await _send(web, "GET", PATH) == shown  # the check wrote nothing
    saved = await _send(web, "PUT", PATH, body)
    assert saved == await _send(web, "GET", PATH) and saved["verdict"] == said
    assert (saved["settings"][SWITCH], saved["settings"][PCT]) == (True, 40)
    after = {prize["id"]: prize for prize in saved["prizes"]}
    before = {prize["id"]: prize for prize in shown["prizes"]}
    empty = shown["prizes"][0]["id"]
    assert after[empty]["free"] == before[empty]["free"] - 500
    assert {key for key in after if after[key] != before[key]} == {empty, row["id"]}
    told = [(who, *rest) for who, *rest in await journal(sessionmaker)]
    assert [(who, what, target) for who, what, target, *_ in told] == [
        (ADMIN, "prize_edit", f"«Барабаны»: приз №{empty}"),
        (ADMIN, "prize_edit", f"«Барабаны»: приз №{row['id']}"),
        (ADMIN, "setting", "«Барабаны» для игроков"),
        (ADMIN, "setting", "«Барабаны»: доля потраченного на крупные, %"),
    ]  # the gears stayed on: not a change
    assert str(was["free"]) in told[1][3] and str(row["free"]) in told[1][4]


async def test_another_admin_sees_it_all_and_changes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    for path in (PATH, SPINS, REPORT):
        assert (await web.get(path, headers=auth(HELPER))).status == 200
    seen = await (await web.get(PATH, headers=auth(HELPER))).json()
    assert seen == shown | {"main_admin": False}
    body = _draft(shown, **{SWITCH: True})
    for method, path in (("PUT", PATH), ("POST", CHECK)):
        refused = await web.request(method, path, json=body, headers=auth(HELPER))
        assert refused.status == 400 and (await refused.json())["message"] == MAIN_ONLY
        assert (await web.request(method, path, json=body, headers=auth(PLAYER))).status == 403
    assert await _send(web, "GET", PATH) == shown and await journal(sessionmaker) == []


async def test_a_refused_save_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{SWITCH: True, PCT: 1})
    _of(body, shown, "stars", 5)["free"] += 10
    _of(body, shown, "stars", 100)["bought"] = 30_000
    said = await _send(web, "POST", CHECK, body)
    assert "85%" in said["refusal"] and said["sides"]["bought"]["over"] is True
    assert said["sides"]["free"]["over"] is False
    assert await _error(web, "PUT", PATH, body) == said["refusal"]
    _of(body, shown, "stars", 100)["bought"] = 100_000
    said = await _send(web, "POST", CHECK, body)
    assert "больше 100%" in said["refusal"] and said["sides"] is None
    assert await _send(web, "GET", PATH) == shown and await journal(sessionmaker) == []


BAD: list[Any] = [
    {},
    {"prizes": []},
    {"settings": {}},
    {"prizes": [], "settings": {}, "more": 1},
    {"prizes": {}, "settings": {}},
    {"prizes": [1], "settings": {}},
    {"prizes": [{"id": 1, "free": 1}], "settings": {}},
    {"prizes": [{"id": [1], "free": 1, "bought": 1}], "settings": {}},
    {"prizes": [{"id": 1, "free": 1.5, "bought": 1}], "settings": {}},
    {"prizes": [{"id": 1, "free": True, "bought": 1}], "settings": {}},
    {"prizes": [{"id": 1, "free": "1", "bought": 1}], "settings": {}},
    {"prizes": [{"id": 1, "free": 1, "bought": 1}] * 2, "settings": {}},
    {"prizes": [], "settings": []},
    {"prizes": [], "settings": {"game_try_price_stars": 1}},
    {"prizes": [], "settings": {SWITCH: 1}},
    {"prizes": [], "settings": {PCT: True}},
    {"prizes": [], "settings": {PCT: "50"}},
]


@pytest.mark.parametrize("body", BAD)
@pytest.mark.parametrize(("method", "path"), [("PUT", PATH), ("POST", CHECK)])
async def test_a_body_that_is_no_draft_is_refused(
    web: TestClient, method: str, path: str, body: Any
) -> None:
    assert "Некорректный" in await _error(web, method, path, body)


async def test_two_saves_at_once_leave_one_whole_table(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    bodies = [_draft(shown), _draft(shown, **{PCT: 30})]
    for body, stars in zip(bodies, (50, 100), strict=True):
        _of(body, shown, "stars", stars)["free"] = 1_500
    await asyncio.gather(*(_send(web, "PUT", PATH, body) for body in bodies))
    saved = await _send(web, "GET", PATH)
    assert saved["settings"][PCT] == 30
    whole = [{key: p[key] for key in ("id", "free", "bought")} for p in saved["prizes"][1:]]
    assert whole in [body["prizes"] for body in bodies]
    assert sum(prize["free"] for prize in saved["prizes"]) == saved["units"]


async def test_the_week_and_the_fund_count_the_players_alone(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, 2, kind="stars", amount=30, cost=25)
    await _play(sessionmaker, kind="videos", amount=1, source="free")
    await _play(sessionmaker, 2, source="bonus")
    await _play(sessionmaker, cost=1_000, user_id=ADMIN)
    await _play(sessionmaker, cost=70, at=utc_now() - timedelta(days=8))
    shown = await _send(web, "GET", PATH)
    assert shown["week"] == {"free": 3, "bought": 2, "income": 50, "given": 181}  # 60 + 120.9
    assert shown["fund"] == 1_120 // 2 - 60  # an admin made one later: his old spins stay paid
    await _play(sessionmaker, kind="stars", amount=1_000)
    assert (await _send(web, "GET", PATH))["fund"] == 1_120 // 2 - 1_060  # below 0 as it is


async def test_the_latest_spins_come_in_pages(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, 20, source="free")
    offer = await _play(sessionmaker, offers=True)
    await _play(sessionmaker, kind="stars", amount=5, admin=True)
    await _play(sessionmaker, kind="stars", amount=5, user_id=HELPER)
    at = utc_now() - timedelta(hours=1)
    last = await _play(
        sessionmaker,
        kind="coupon",
        amount=20,
        cost=25,
        at=at,
        round_of=offer,
        gears=8,
        added=True,
    )
    first = await _send(web, "GET", SPINS)
    assert len(first["spins"]) == 20 and first["spins"][0] == {
        "id": last,
        "at": pytest.approx((at - at.replace(1970, 1, 1, 0, 0, 0, 0)).total_seconds(), abs=1),
        "player": "Анна Сергеевна",
        "ticket": "bought",
        "kind": "coupon",
        "amount": 20,
        "cost": 25,
        "gears": 8,
        "added": True,
    }
    assert first["spins"][1]["id"] == offer and first["spins"][1]["gears"] is None
    rest = await _send(web, "GET", f"{SPINS}?before={first['next']}")
    assert len(rest["spins"]) == 2 and rest["next"] is None
    ids = [spin["id"] for spin in first["spins"] + rest["spins"]]
    assert ids == sorted(set(ids), reverse=True) and len(ids) == 22


async def test_the_report_says_when_it_is_too_early_to_judge(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    nothing = await _send(web, "GET", REPORT)
    assert nothing == {
        "days": 7,
        "players": 0,
        "spins": 0,
        "bought": 0,
        "hits": None,
        "back": None,
        "prizes": [],
    }
    await _play(sessionmaker, 3, kind="stars", amount=5, cost=25)
    await _play(sessionmaker, 9, source="free")
    found = await _send(web, "GET", f"{REPORT}?days=30")
    assert (found["days"], found["players"], found["spins"], found["bought"]) == (30, 1, 12, 3)
    assert found["hits"] == {
        "fact": 0.25,
        "plan": pytest.approx(0.462 * 9 / 12 + 0.591 / 4),
        "early": True,
    }
    assert found["back"]["fact"] == pytest.approx(0.2) and found["back"]["early"] is True
    assert found["back"]["plan"] == pytest.approx(0.4309, abs=1e-4) and found["back"]["stray"] > 1
    named = {(row["kind"], row["amount"]): row for row in found["prizes"]}
    assert named["empty", 0]["came"] == 9 and named["empty", 0]["early"] is False
    assert named["stars", 5] == {
        "kind": "stars",
        "amount": 5,
        "came": 3,
        "plan": 1.6,
        "early": True,
    }
    assert [row["kind"] for row in found["prizes"]][:2] == ["stars", "stars"]
    assert found["prizes"][-1]["kind"] == "empty"


async def test_free_spins_alone_say_nothing_of_a_bought_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _play(sessionmaker, source="free")
    found = await _send(web, "GET", f"{REPORT}?days=1")
    assert found["back"] is None and found["hits"]["fact"] == 0


@pytest.mark.parametrize(
    "query", ["spins?before=x", "spins?before=-1", f"spins?before={'9' * 20}", "report?days=2"]
)
async def test_a_wrong_address_is_refused(web: TestClient, query: str) -> None:
    assert "Некорректный" in await _error(web, "GET", f"{PATH}/{query}")
