"""The star wallet: plays paid with stars and topping up (the history: test_history.py)."""

from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app
from tests.handlers.harness import INVOICE_LINK, TEST_TOKEN, RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, play, user_row

pytestmark = pytest.mark.usefixtures("new_game_on", "no_streak")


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
    await give(sessionmaker, stars=100, out=0)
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
    await give(sessionmaker, stars=100, out=0)
    first = await (await play(web, game_id, tier_id, "paid-req-0001", pay="stars")).json()
    again = await (await play(web, game_id, tier_id, "paid-req-0001", pay="stars")).json()
    assert again == first
    assert (await user_row(sessionmaker)).game_stars == 75 and len(await moves(sessionmaker)) == 1


async def test_too_few_stars_is_a_no_stars_answer_and_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=24, out=0)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars")
    body = await resp.json()
    assert resp.status == 400 and body["error"] == "no_stars" and body["message"]
    assert (await user_row(sessionmaker)).game_stars == 24 and await moves(sessionmaker) == []


async def test_won_stars_do_not_pay_for_a_play(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """They are only to be taken out (owner 2026-12-24)."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=1024, out=1000)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars")
    assert resp.status == 400 and (await resp.json())["error"] == "no_stars"
    assert (await user_row(sessionmaker)).game_stars_out == 1000


async def test_without_pay_no_tries_is_what_it_was(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100, out=0)
    resp = await play(web, game_id, tier_id, "paid-req-0001")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert (await user_row(sessionmaker)).game_stars == 100


async def test_stars_are_not_taken_while_a_try_is_left(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await give(sessionmaker, stars=100, out=0)
    body = await (await play(web, game_id, tier_id, pay="stars")).json()  # the day's free try
    assert body["free"] is True and body["stars_balance"] == 100
    assert await moves(sessionmaker) == []


async def _try_costs(sessionmaker: async_sessionmaker, stars: int) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", str(stars))
        await session.commit()


async def test_a_price_raised_since_the_page_showed_it_takes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _try_costs(sessionmaker, 50)
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100, out=0)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars", price=25)
    body = await resp.json()
    assert resp.status == 409 and body["error"] == "price_changed" and body["message"]
    assert (await user_row(sessionmaker)).game_stars == 100 and await moves(sessionmaker) == []
    # the page read the price again: the same play at the new price goes through
    resp = await play(web, game_id, tier_id, "paid-req-0002", pay="stars", price=50)
    assert resp.status == 200 and (await user_row(sessionmaker)).game_stars == 50


async def test_a_price_lowered_since_the_page_showed_it_charges_the_lower_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _try_costs(sessionmaker, 10)
    await _spent_free_try(web, game_id, tier_id)
    await give(sessionmaker, stars=100, out=0)
    resp = await play(web, game_id, tier_id, "paid-req-0001", pay="stars", price=25)
    assert resp.status == 200 and (await user_row(sessionmaker)).game_stars == 90


async def test_a_shown_price_does_not_matter_while_a_try_is_left(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),))
    await _try_costs(sessionmaker, 50)
    await give(sessionmaker, stars=100, out=0)
    resp = await play(web, game_id, tier_id, pay="stars", price=25)  # the day's free try
    assert resp.status == 200 and (await user_row(sessionmaker)).game_stars == 100


@pytest.mark.parametrize(
    "extra", [{"pay": "gold"}, {"pay": 1}, {"deck": "yes"}, {"deck": 1}, {"price": "25"}]
)
async def test_a_malformed_pay_or_deck_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker, extra: dict
) -> None:
    game_id, tier_id = await open_game(sessionmaker)
    resp = await play(web, game_id, tier_id, **extra)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


@pytest.mark.usefixtures("topup_on")
async def test_topping_up_opens_a_stars_invoice_for_that_many_stars(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/wallet/topup", headers=auth(), json={"stars": 100})
    async with sessionmaker() as session:
        [invoice] = list(await Uow(session).invoices.open_for(PLAYER))
    assert resp.status == 200
    # (the page tells the payment by this very invoice: `settled` of the state)
    assert await resp.json() == {"url": INVOICE_LINK, "id": invoice.id}
    assert (invoice.kind, invoice.item, invoice.method, invoice.stars) == (
        "game_stars",
        100,
        "stars",
        100,
    )
    assert isinstance(invoice, Invoice)


@pytest.mark.usefixtures("topup_on")
async def test_a_paid_invoice_not_credited_yet_is_not_handed_out_again(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)

    async def bill(**extra: object) -> int:
        body = {"stars": 50, **extra}
        resp = await paying.post("/api/wallet/topup", headers=auth(), json=body)
        assert resp.status == 200
        return (await resp.json())["id"]

    first = await bill()
    assert await bill() == first  # a second tap: the same link
    second = await bill(paid=[first])
    assert second != first  # paid already: a second payment of it would give nothing
    assert await bill(paid=[first, second]) not in (first, second)
    assert await bill(paid="x") != first and await bill(paid=[None, "1", True]) != first


@pytest.mark.usefixtures("topup_on")
async def test_an_own_amount_opens_an_invoice_for_exactly_that_many_stars(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/wallet/topup", headers=auth(), json={"stars": 120})
    assert resp.status == 200
    async with sessionmaker() as session:
        [invoice] = list(await Uow(session).invoices.open_for(PLAYER))
    assert (invoice.kind, invoice.item, invoice.stars) == ("game_stars", 120, 120)


async def test_no_stars_are_sold_while_the_top_up_is_closed(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert (await (await paying.get("/api/state", headers=auth())).json())["topup"] is None
    resp = await paying.post("/api/wallet/topup", headers=auth(), json={"stars": 100})
    assert resp.status == 400 and "больше не продаются" in (await resp.json())["message"]


@pytest.mark.usefixtures("topup_on")
@pytest.mark.parametrize(
    "body",
    [
        {"stars": 9},
        {"stars": 10_001},
        {"stars": 0},
        {"stars": "50"},
        {},
        {"stars": 100, "method": "paypal"},
        {"stars": 100, "method": 1},
    ],
)
async def test_only_a_pack_or_an_own_amount_in_the_bounds_by_a_method_of_the_page(
    paying: TestClient, sessionmaker: async_sessionmaker, body: dict
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/wallet/topup", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
