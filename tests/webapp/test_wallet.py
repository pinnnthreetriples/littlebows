"""The star wallet: plays paid with stars, topping up, and the ledger's history."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app
from tests.handlers.harness import INVOICE_LINK, TEST_TOKEN, RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, play, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture
async def paying(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> AsyncIterator[TestClient]:
    stars_bot = Bot(TEST_TOKEN, session=RecordingSession())
    app = build_app(config, sessionmaker, bot, StarsBot(bot=stars_bot))
    async with TestClient(TestServer(app)) as client:
        yield client
    await stars_bot.session.close()


async def _spent_free_try(web: TestClient, game_id: int, tier_id: int) -> None:
    assert (await play(web, game_id, tier_id, "free-req-0001")).status == 200


async def test_with_no_try_left_stars_pay_for_the_play(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars")
    body = await resp.json()
    assert resp.status == 200 and body["free"] is False and body["stars_balance"] == 75
    assert (await user_row(sessionmaker)).game_stars == 75
    assert await moves(sessionmaker) == [("spin", -25, body["play_id"])]
    async with sessionmaker() as session:
        row = await session.get(GamePlay, body["play_id"])
        assert row is not None and row.source == "bought"


async def test_a_replay_of_a_paid_play_does_not_charge_twice(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100)
    first = await (await play(web, game_id, tier_id, "paid-req-0001", pay="stars")).json()
    again = await (await play(web, game_id, tier_id, "paid-req-0001", pay="stars")).json()
    assert again == first
    assert (await user_row(sessionmaker)).game_stars == 75 and len(await moves(sessionmaker)) == 1


async def test_too_few_stars_is_a_no_stars_answer_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=24)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars")
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "no_stars" and body["message"]
    assert (await user_row(sessionmaker)).game_stars == 24 and await moves(sessionmaker) == []


async def test_without_pay_no_tries_is_what_it_was(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100)
    resp = await play(web, game_id, tier_id, "paid-req-0001")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert (await user_row(sessionmaker)).game_stars == 100


async def test_stars_are_not_taken_while_a_try_is_left(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await give(sessionmaker, stars=100)
    body = await (await play(web, game_id, tier_id, pay="stars")).json()  # the day's free try
    assert body["free"] is True and body["stars_balance"] == 100
    assert await moves(sessionmaker) == []


@pytest.mark.parametrize("extra", [{"pay": "gold"}, {"pay": 1}, {"deck": "yes"}, {"deck": 1}])
async def test_a_malformed_pay_or_deck_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker, extra: dict
) -> None:
    game_id, tier_id = await open_game(sessionmaker)
    resp = await play(web, game_id, tier_id, **extra)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


async def test_topping_up_opens_a_stars_invoice_for_that_many_stars(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/wallet/topup", headers=auth(), json={"stars": 100})
    assert resp.status == 200 and await resp.json() == {"url": INVOICE_LINK}
    async with sessionmaker() as session:
        [invoice] = list(await Uow(session).invoices.open_for(PLAYER))
    assert (invoice.kind, invoice.item, invoice.method, invoice.stars) == (
        "game_stars",
        100,
        "stars",
        100,
    )
    assert isinstance(invoice, Invoice)


@pytest.mark.parametrize("body", [{"stars": 75}, {"stars": 0}, {"stars": "50"}, {}])
async def test_only_the_packs_can_be_topped_up(
    paying: TestClient, sessionmaker: async_sessionmaker, body: dict
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/wallet/topup", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


async def _fill(maker: async_sessionmaker, user_id: int, count: int) -> None:
    async with maker() as session:
        session.add_all(
            StarMove(user_id=user_id, amount=n, kind="win", ref=n) for n in range(count)
        )
        await session.commit()


async def test_the_history_is_paged_newest_first_and_only_the_callers(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await _fill(sessionmaker, PLAYER, 35)
    async with sessionmaker() as session:
        await Uow(session).users.touch(PLAYER + 1, None, "Борис", "webapp")
        await session.commit()
    await _fill(sessionmaker, PLAYER + 1, 3)
    page = await (await web.get("/api/wallet/history", headers=auth())).json()
    assert len(page["items"]) == 30 and page["next"] == page["items"][-1]["id"]
    ids = [item["id"] for item in page["items"]]
    assert ids == sorted(ids, reverse=True)
    assert set(page["items"][0]) == {"id", "kind", "amount", "at"}
    assert page["items"][0]["at"].endswith("Z")
    rest = await (
        await web.get(f"/api/wallet/history?before={page['next']}", headers=auth())
    ).json()
    assert len(rest["items"]) == 5 and rest["next"] is None
    async with sessionmaker() as session:
        mine = set(await session.scalars(select(StarMove.id).where(StarMove.user_id == PLAYER)))
    assert set(ids) | {item["id"] for item in rest["items"]} == mine


async def test_a_bad_cursor_is_a_notice(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    for before in ("abc", "1" * 19, ""):  # 19 digits is past any id
        resp = await web.get(f"/api/wallet/history?before={before}", headers=auth())
        assert resp.status == 400, before
