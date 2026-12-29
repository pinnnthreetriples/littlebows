"""A save of the owner's page «БАРАБАНЫ» (webapp/admin_reels.py) when the table was changed elsewhere
meanwhile, when it comes twice and when two come at once."""

import asyncio
from typing import Any

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.games.reels import editor, page, table, terms
from tests.journal_rows import journal
from tests.unit.test_reels_seed import PROD_PRICE, PROD_SECTORS
from tests.webapp.conftest import ADMIN, PLAYER, auth
from tests.webapp.reels_table_helpers import CHECK, PATH, PCT, chances_of, draft_of, put_of, row_of
from tests.webapp.test_admin import _send


@pytest.fixture(autouse=True)
async def _prod_terms(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.set_sectors(PROD_SECTORS)
        await uow.settings.set(terms.PRICE, str(PROD_PRICE))
        await uow.commit()


async def test_chances_changed_elsewhere_are_not_put_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The sheet «было → станет» listed one prize; another was changed meanwhile, in the bot."""
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown, **{PCT: 40})
    row_of(body, shown, "stars", 5)["bought"] = 11_000
    fifty = row_of(body, shown, "stars", 50)["id"]
    async with sessionmaker() as session:
        uow = Uow(session)
        one = await editor.prize_of(uow, fifty)
        await editor.edit_prize(uow, one, paid_weight=500)
        await uow.commit()
    there = await _send(web, "GET", PATH)
    assert there != shown
    refused = await _send(web, "PUT", PATH, put_of(shown, body), 409)
    assert refused == {"error": "reels_changed", "message": table.OTHER_CHANCES}
    assert await _send(web, "GET", PATH) == there and await journal(sessionmaker) == []
    again = draft_of(there, **{PCT: 40})  # the page reads the table again and keeps the change
    row_of(again, there, "stars", 5)["bought"] = 11_000
    saved = await _send(web, "PUT", PATH, put_of(there, again))
    assert (
        row_of(draft_of(saved), saved, "stars", 50)["bought"]
        == row_of(again, there, "stars", 50)["bought"]
    )
    assert saved["settings"][PCT] == 40


async def test_a_prize_removed_in_the_bot_is_told_to_a_save_and_to_a_check(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown)
    async with sessionmaker() as session:
        uow = Uow(session)
        gone = await editor.prize_of(uow, row_of(body, shown, "videos", 10)["id"])
        await editor.delete_prize(uow, gone)
        await uow.commit()
    told = {"error": "reels_changed", "message": table.OTHER_PRIZES}
    assert await _send(web, "PUT", PATH, put_of(shown, body), 409) == told
    assert await _send(web, "POST", CHECK, body, 409) == told


@pytest.mark.parametrize("other", [{"kind": "discount", "amount": 25}, {"amount": 6}])
async def test_a_chance_is_not_saved_to_a_prize_that_became_another(
    web: TestClient, sessionmaker: async_sessionmaker, other: dict[str, Any]
) -> None:
    """The bot turned it into another under the same id, with the same chance."""
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown)
    five = row_of(body, shown, "stars", 5)
    five["free"] += 10
    async with sessionmaker() as session:
        uow = Uow(session)
        await editor.edit_prize(uow, await editor.prize_of(uow, five["id"]), **other)
        await uow.commit()
    there = await _send(web, "GET", PATH)
    assert chances_of(there) == chances_of(shown)
    refused = await _send(web, "PUT", PATH, put_of(shown, body), 409)
    assert refused == {"error": "reels_changed", "message": table.OTHER_PRIZES}
    assert await _send(web, "GET", PATH) == there and await journal(sessionmaker) == []
    assert (await _send(web, "PUT", PATH, put_of(there, body)))["prizes"] != there["prizes"]


async def test_a_limit_changed_elsewhere_is_not_written_over(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Also when the save comes again after its answer was lost and the bot has changed it since."""
    shown = await _send(web, "GET", PATH)
    body = put_of(shown, draft_of(shown, **{PCT: 40}))
    assert (await _send(web, "PUT", PATH, body))["settings"][PCT] == 40
    async with sessionmaker() as session:
        uow = Uow(session)
        await editor.set_setting(uow, PCT, 30)
        await uow.commit()
    there, told = await _send(web, "GET", PATH), await journal(sessionmaker)
    refused = await _send(web, "PUT", PATH, body, 409)
    assert refused == {"error": "reels_changed", "message": table.OTHER_SETTINGS}
    assert await _send(web, "GET", PATH) == there and await journal(sessionmaker) == told
    again = put_of(there, draft_of(there, **{PCT: 40}))
    assert (await _send(web, "PUT", PATH, again))["settings"][PCT] == 40


async def test_the_same_save_again_is_no_refusal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Its answer was lost, so the page sends it once more, drawn from the table before it."""
    shown = await _send(web, "GET", PATH)
    body = draft_of(shown, **{PCT: 40})
    row_of(body, shown, "stars", 5)["free"] += 10
    saved = await _send(web, "PUT", PATH, put_of(shown, body))
    told = await journal(sessionmaker)
    assert await _send(web, "PUT", PATH, put_of(shown, body)) == saved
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
    body = draft_of(shown, **{PCT: 40})
    monkeypatch.setattr(page, "table_json", slowly)
    assert (await _send(web, "PUT", PATH, put_of(shown, body)))["settings"][PCT] == 40


async def test_of_two_saves_at_once_one_is_told_of_the_other(web: TestClient) -> None:
    shown = await _send(web, "GET", PATH)
    bodies = [draft_of(shown), draft_of(shown, **{PCT: 30})]
    for body, stars, free in zip(bodies, (50, 100), (600, 300), strict=True):
        row_of(body, shown, "stars", stars)["free"] = free
    answers = await asyncio.gather(
        *(
            web.request("PUT", PATH, json=put_of(shown, body), headers=auth(ADMIN))
            for body in bodies
        )
    )
    said = [answer.status for answer in answers]
    assert sorted(said) == [200, 409]
    saved, passed = await _send(web, "GET", PATH), said.index(200)
    assert saved["settings"][PCT] == [int(DEFAULTS[PCT]), 30][passed]
    assert chances_of(saved) == bodies[passed]["prizes"]
    assert sum(prize["free"] for prize in saved["prizes"]) == saved["units"]
