"""The owner's page «БАРАБАНЫ» reads what the server sends: every field of the answers of
/api/admin/reels is in the page's `reelsTable.ts`, and it reads no other. The players' answers are
held by test_next_game_contract.py; this file of the owner's is not one of those it reads."""

import re
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import table
from shop_bot.webapp.admin_reels import CHANGED
from tests.reels_setup import past
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.contract_shapes import GAME
from tests.webapp.reels_helpers import shop
from tests.webapp.reels_table_helpers import CHECK, PATH, draft_of

COMMENT = re.compile(r"/\*.*?\*/|//[^\n]*", re.DOTALL)
SOURCE = COMMENT.sub("", (GAME / "src" / "services" / "reelsTable.ts").read_text(encoding="utf-8"))
EDITOR = GAME / "src" / "screens" / "editor"


def _fields(name: str) -> set[str]:
    """The names at the first level of `export interface <name>`."""
    body = SOURCE.split(f"export interface {name} {{", 1)[1]
    depth, first = 0, ""
    for sign in body:
        depth += (sign in "{[<(") - (sign in "}]>)")
        if depth < 0:
            break
        first += sign if depth == 0 else " "
    return set(re.findall(r"(\w+)\??:", first))


def _inner(name: str, field: str) -> set[str]:
    """The names of the object written in place as `field` of the interface."""
    body = SOURCE.split(f"export interface {name} {{", 1)[1]
    found = re.search(rf"\b{field}: \{{([^}}]*)\}}", body)
    assert found, f"{name}.{field} is written another way"
    return set(re.findall(r"(\w+)\??:", found[1]))


def _names(const: str) -> list[str]:
    found = re.search(rf"export const {const} = \[([^\]]*)\]", SOURCE)
    assert found
    return re.findall(r'"(\w+)"', found[1])


async def _get(web: TestClient, path: str) -> dict[str, Any]:
    resp = await web.get(path, headers=auth(ADMIN))
    assert resp.status == 200, await resp.text()
    return await resp.json()


@pytest.fixture
async def shown(web: TestClient, sessionmaker: async_sessionmaker) -> dict[str, Any]:
    async with sessionmaker() as session:
        uow = Uow(session)
        await shop(sessionmaker)
        await past(uow, "stars", 5, cost=25, user_id=PLAYER)
        await uow.commit()
    return await _get(web, PATH)


async def test_the_table(web: TestClient, shown: dict[str, Any]) -> None:
    assert set(shown) == _fields("ReelsState")
    assert set(shown["terms"]) == _inner("ReelsState", "terms")
    assert set(shown["week"]) == _inner("ReelsState", "week")
    assert set(shown["settings"]) == set(_names("NUMBERS") + _names("SWITCHES")) == set(table.KEYS)
    assert set(shown["ranges"]) == set(_names("NUMBERS"))
    resp = await web.post(CHECK, headers=auth(ADMIN), json=draft_of(shown))
    assert resp.status == 200, await resp.text()
    assert set(await resp.json()) == set(shown["verdict"]) == _fields("Verdict")


async def test_the_spins_and_the_report(web: TestClient, shown: dict[str, Any]) -> None:
    spins = await _get(web, f"{PATH}/spins")
    assert set(spins) == _fields("ReelSpins")
    assert set(spins["spins"][0]) == _fields("ReelSpinRow")
    report = await _get(web, f"{PATH}/report?days=7")
    assert set(report) == _fields("ReelsReport")


async def test_a_prize_and_what_its_tickets_give(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _get(web, PATH)  # the table a new database starts with
    assert all(set(prize) == _fields("ReelRow") for prize in shown["prizes"])
    assert all(set(side) == _fields("SideFigures") for side in shown["verdict"]["sides"].values())


def test_the_refusal_the_page_knows_by_its_code() -> None:
    page = "\n".join(part.read_text(encoding="utf-8") for part in EDITOR.glob("*.ts"))
    for code, _status in CHANGED.values():
        assert f'"{code}"' in page
