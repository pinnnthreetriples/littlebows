"""The owner's page «БАРАБАНЫ» (/api/admin/reels, webapp/admin_reels.py): what it shows, who may
change it, and that a save writes all of it or nothing."""

import asyncio
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.seed_reels import PRIZES
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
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
