"""The owner's page «БАРАБАНЫ» (/api/admin/reels, webapp/admin_reels.py): what it shows, who may
change it, and that a save writes all of it or nothing."""

import asyncio
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import editor, page, table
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
    """The page's body of a check for the table as it is shown."""
    return {"prizes": _chances(shown), "settings": settings}


def _chances(shown: dict[str, Any]) -> list[dict[str, int]]:
    return [
        {key: prize[key] for key in ("id", "free", "bought")}
        for prize in shown["prizes"]
        if prize["kind"] != "empty"
    ]


def _put(shown: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    """The body of a save: the draft and the chances its page was drawn from."""
    return body | {"was": _chances(shown)}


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
    for side, back, most in (("bought", 0.4309, 0.4569), ("free", 0.1337, 0.1533)):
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
    saved = await _send(web, "PUT", PATH, _put(shown, body))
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
    whole = await web.request("PUT", PATH, json=_put(shown, body), headers=auth(HELPER))
    assert (await whole.json())["message"] == MAIN_ONLY
    assert await _send(web, "GET", PATH) == shown and await journal(sessionmaker) == []


async def test_a_refused_save_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{SWITCH: True, PCT: 1})
    _of(body, shown, "stars", 5)["free"] += 10
    _of(body, shown, "stars", 100)["bought"] = 30_000
    said = await _send(web, "POST", CHECK, body)
    assert "85\N{NO-BREAK SPACE}%" in said["refusal"] and said["sides"]["bought"]["over"] is True
    assert said["sides"]["free"]["over"] is False
    assert await _error(web, "PUT", PATH, _put(shown, body)) == said["refusal"]
    _of(body, shown, "stars", 100)["bought"] = 100_000
    said = await _send(web, "POST", CHECK, body)
    assert "больше 100\N{NO-BREAK SPACE}%" in said["refusal"] and said["sides"] is None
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
    if method == "PUT" and body:
        body = {"was": []} | body
    assert "Некорректный" in await _error(web, method, path, body)


async def test_a_save_must_tell_what_it_was_drawn_from(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    for body in (_draft(shown), _draft(shown) | {"was": [{"id": 1, "free": 1}]}):
        assert "Некорректный" in await _error(web, "PUT", PATH, body)


async def test_chances_changed_elsewhere_are_not_put_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The sheet «было → станет» listed one prize; another was changed meanwhile, in the bot."""
    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{PCT: 40})
    _of(body, shown, "stars", 5)["bought"] = 12_000
    fifty = _of(body, shown, "stars", 50)["id"]
    async with sessionmaker() as session:
        uow = Uow(session)
        one = await editor.prize_of(uow, fifty)
        await editor.edit_prize(uow, one, paid_weight=500)
        await uow.commit()
    there = await _send(web, "GET", PATH)
    assert there != shown
    refused = await _send(web, "PUT", PATH, _put(shown, body), 409)
    assert refused == {"error": "reels_changed", "message": table.OTHER_CHANCES}
    assert await _send(web, "GET", PATH) == there and await journal(sessionmaker) == []
    again = _draft(there, **{PCT: 40})  # the page reads the table again and keeps the change
    _of(again, there, "stars", 5)["bought"] = 12_000
    saved = await _send(web, "PUT", PATH, _put(there, again))
    assert (
        _of(_draft(saved), saved, "stars", 50)["bought"] == _of(again, there, "stars", 50)["bought"]
    )
    assert saved["settings"][PCT] == 40


async def test_a_prize_removed_in_the_bot_is_told_to_a_save_and_to_a_check(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = _draft(shown)
    async with sessionmaker() as session:
        uow = Uow(session)
        gone = await editor.prize_of(uow, _of(body, shown, "videos", 10)["id"])
        await editor.delete_prize(uow, gone)
        await uow.commit()
    told = {"error": "reels_changed", "message": table.OTHER_PRIZES}
    assert await _send(web, "PUT", PATH, _put(shown, body), 409) == told
    assert await _send(web, "POST", CHECK, body, 409) == told


async def test_the_same_save_again_is_no_refusal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Its answer was lost, so the page sends it once more, drawn from the table before it."""
    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{PCT: 40})
    _of(body, shown, "stars", 5)["free"] += 10
    saved = await _send(web, "PUT", PATH, _put(shown, body))
    told = await journal(sessionmaker)
    assert await _send(web, "PUT", PATH, _put(shown, body)) == saved
    assert await journal(sessionmaker) == told


async def test_nobody_waits_while_the_answer_of_a_save_is_counted(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The statistics go over every spin ever made: the database's one writer is free by then."""
    count = page.table_json

    async def slowly(uow: Uow, *args: Any) -> dict[str, Any]:
        async with sessionmaker() as session:
            await session.execute(text("PRAGMA busy_timeout=0"))
            session.add(User(id=PLAYER, first_name="Анна"))
            await session.commit()  # «database is locked» while the save is not committed
        return await count(uow, *args)

    shown = await _send(web, "GET", PATH)
    body = _draft(shown, **{PCT: 40})
    monkeypatch.setattr(page, "table_json", slowly)
    assert (await _send(web, "PUT", PATH, _put(shown, body)))["settings"][PCT] == 40


async def test_of_two_saves_at_once_one_is_told_of_the_other(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    bodies = [_draft(shown), _draft(shown, **{PCT: 30})]
    for body, stars in zip(bodies, (50, 100), strict=True):
        _of(body, shown, "stars", stars)["free"] = 1_500
    answers = await asyncio.gather(
        *(web.request("PUT", PATH, json=_put(shown, body), headers=auth(ADMIN)) for body in bodies)
    )
    said = [answer.status for answer in answers]
    assert sorted(said) == [200, 409]
    saved, passed = await _send(web, "GET", PATH), said.index(200)
    assert saved["settings"][PCT] == [50, 30][passed]
    assert _chances(saved) == bodies[passed]["prizes"]
    assert sum(prize["free"] for prize in saved["prizes"]) == saved["units"]
