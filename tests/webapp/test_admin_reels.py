"""The owner's page «БАРАБАНЫ» (/api/admin/reels, webapp/admin_reels.py): what it shows, who may
change it, and that a save writes all of it or nothing."""

from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import terms
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.seed_reels import PRIZES
from tests.handlers.harness import TEST_TOKEN
from tests.journal_rows import journal
from tests.unit.test_reels_seed import PROD_PRICE, PROD_SECTORS
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.reels_table_helpers import CHECK, GEARS, PATH, PCT, draft_of, put_of, row_of
from tests.webapp.test_admin import _error, _send

SPINS, REPORT = f"{PATH}/spins", f"{PATH}/report"
HELPER = 9002  # an admin who is not the main one
MAIN_ONLY = "Барабаны меняет только главный админ."


@pytest.fixture(autouse=True)
async def _prod_terms(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.set_sectors(PROD_SECTORS)
        await uow.settings.set(terms.PRICE, str(PROD_PRICE))
        await uow.commit()


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN, webapp_url="https://games.test", admin_ids=(ADMIN, HELPER)
    )


async def test_the_page_shows_the_table_and_what_it_gives(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    assert shown["units"] == 100_000 and len(shown["prizes"]) == len(PRIZES)
    first = {"id": shown["prizes"][1]["id"], "kind": "stars", "amount": 5}
    line = {"symbol": "🐴 Лошадь", "length": 3, "rows": 1, "free": 12_000, "bought": 12_000}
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
        "reels_fund_pct": 65,
    }
    assert shown["ranges"]["reels_fund_pct"] == [0, 100]
    assert shown["terms"] == {"price": PROD_PRICE, "cents": 50, "key_stars": pytest.approx(45.1)}
    sides, limits = shown["verdict"]["sides"], {"free": 0.25, "bought": 0.765}
    for side, back, most in (("bought", 0.5760, 0.6887), ("free", 0.1505, 0.2225)):
        assert (sides[side]["limit"], sides[side]["over"]) == (limits[side], False)
        assert (sides[side]["back"], sides[side]["most"]) == pytest.approx((back, most), abs=1e-4)
    assert sides["free"]["hit"] == pytest.approx(0.450)
    assert shown["verdict"]["refusal"] is None and shown["verdict"]["never"] == {}
    assert shown["fund"] == 0 and shown["main_admin"] is True
    assert shown["week"] == {"free": 0, "bought": 0, "income": 0, "given": 0}


async def test_a_save_answers_with_what_is_saved_and_tells_the_journal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown, **{SWITCH: True, GEARS: True, PCT: 40})
    row = row_of(body, shown, "stars", 50)
    was = dict(row)
    row["free"] += 500
    said = await _send(web, "POST", CHECK, body)
    assert await _send(web, "GET", PATH) == shown  # the check wrote nothing
    saved = await _send(web, "PUT", PATH, put_of(shown, body))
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
    body = draft_of(shown, **{SWITCH: True})
    for method, path in (("PUT", PATH), ("POST", CHECK)):
        refused = await web.request(method, path, json=body, headers=auth(HELPER))
        assert refused.status == 400 and (await refused.json())["message"] == MAIN_ONLY
        assert (await web.request(method, path, json=body, headers=auth(PLAYER))).status == 403
    whole = await web.request("PUT", PATH, json=put_of(shown, body), headers=auth(HELPER))
    assert (await whole.json())["message"] == MAIN_ONLY
    assert await _send(web, "GET", PATH) == shown and await journal(sessionmaker) == []


async def test_a_refused_save_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown, **{SWITCH: True, PCT: 1})
    row_of(body, shown, "stars", 5)["free"] += 10
    row_of(body, shown, "stars", 100)["bought"] = 30_000
    said = await _send(web, "POST", CHECK, body)
    assert "76\N{NO-BREAK SPACE}%" in said["refusal"] and said["sides"]["bought"]["over"] is True
    assert said["sides"]["free"]["over"] is False
    assert await _error(web, "PUT", PATH, put_of(shown, body)) == said["refusal"]
    row_of(body, shown, "stars", 100)["bought"] = 100_000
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
        body = {"was": {"prizes": [], "settings": {}}} | body
    assert "Некорректный" in await _error(web, method, path, body)


ONE = {"id": 1, "kind": "stars", "amount": 5, "free": 1, "bought": 1}
BAD_WAS: list[Any] = [
    None,
    [],
    {"prizes": []},
    {"prizes": [], "settings": {PCT: 50}, "more": 1},
    {"prizes": [{"id": 1, "free": 1, "bought": 1}], "settings": {PCT: 50}},
    {"prizes": [ONE | {"kind": 5}], "settings": {PCT: 50}},
    {"prizes": [ONE | {"kind": ["stars"]}], "settings": {PCT: 50}},
    {"prizes": [ONE | {"amount": "5"}], "settings": {PCT: 50}},
    {"prizes": [ONE, ONE], "settings": {PCT: 50}},
    {"prizes": [ONE], "settings": {}},  # the old value of the setting it changes is not told
    {"prizes": [ONE], "settings": {PCT: 50, GEARS: True}},
    {"prizes": [ONE], "settings": {PCT: "50"}},
]


@pytest.mark.parametrize("was", BAD_WAS)
async def test_a_save_must_tell_what_it_was_drawn_from(web: TestClient, was: Any) -> None:
    body = draft_of(await _send(web, "GET", PATH), **{PCT: 40})
    assert "Некорректный" in await _error(web, "PUT", PATH, body)
    assert "Некорректный" in await _error(web, "PUT", PATH, body | {"was": was})
