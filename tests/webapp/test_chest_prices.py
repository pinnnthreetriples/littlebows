"""What the videos of the chests cost, in tries (services/games/video_price.py): taken once, only the
price the page shows, and the offers made while it was in stars take today's."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.chest_helpers import TWO, chest_row, owned, pick, to_the_video
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.deck_helpers import give, moves, sent, user_row
from tests.webapp.test_sale_chests import FULL, UNIT, _act, _won

pytestmark = pytest.mark.usefixtures("new_game_on")


async def test_open_all_takes_the_tries_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    resp = await pick(web, body["play_id"], "all")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None  # still waiting
    await give(sessionmaker, stars=200, tries=(2, 5))
    both = [await pick(web, body["play_id"], "all") for _ in range(2)]  # a tap and its repeat
    answers = [await r.json() for r in both]
    assert all(r.status == 200 for r in both) and {a["outcome"] for a in answers} == {"all"}
    assert [a["tries"] for a in answers] == [1, 1]
    # a page opened before the prices were in tries counts its stars by this one
    assert [a["stars_balance"] for a in answers] == [200, 200]
    row = await user_row(sessionmaker)
    assert (row.bonus_tries, row.game_tries) == (0, 1)  # the won ones first
    assert row.game_stars == 200 and await moves(sessionmaker) == []  # the won stars are left
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert len(lines) == 3 and mine == 3
    chest = await chest_row(sessionmaker, body["play_id"])
    assert (chest.paid_tries, chest.paid_bought, chest.paid) == (TWO, 4, 0)
    assert (await sent(web, bot))[-1].startswith("🎉 Анна, видео твоё!")


@pytest.mark.parametrize("shown", [None, 120, TWO - 1])
async def test_a_win_page_that_shows_another_price_pays_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, shown: int | None
) -> None:
    """A page opened before the prices were in tries names none, or the stars."""
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 200))
    resp = await pick(web, body["play_id"], "all", price=shown)
    assert resp.status == 409 and (await resp.json())["error"] == "price_changed"
    assert (await user_row(sessionmaker)).game_tries == 200
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None


async def test_chests_from_before_the_prices_in_tries_take_todays_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(NewbieChest).values(price=120, price_tries=None))
        await Uow(session).settings.set("video_price_tries", "4")
        await session.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["chests"]["price"] == 8
    await give(sessionmaker, tries=(0, 8))
    assert (await pick(web, body["play_id"], "all", price=8)).status == 200
    assert (await user_row(sessionmaker)).game_tries == 0


@pytest.mark.parametrize("shown", [None, 60, FULL])
async def test_a_sale_page_that_shows_another_price_pays_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, shown: int | None
) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(0, 200))
    resp = await _act(web, body["play_id"], "all", price=shown)
    assert resp.status == 409 and (await resp.json())["error"] == "price_changed"
    assert (await user_row(sessionmaker)).game_tries == 200


async def test_an_offer_from_before_the_prices_in_tries_takes_todays_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    async with sessionmaker() as session:
        old = {"price": 80, "unit": 60, "price_tries": None, "unit_tries": None}
        await session.execute(update(SaleChest).values(**old))
        await session.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["sale"]["price"], last["sale"]["unit"]) == (FULL, UNIT)
    await give(sessionmaker, tries=(0, 6))
    assert (await _act(web, body["play_id"], "all")).status == 200
    assert (await user_row(sessionmaker)).game_tries == 0


async def _bought(maker: async_sessionmaker) -> None:
    """The player's pack of five tries, paid with money."""
    async with maker() as session:
        pack = {"kind": "game_tries", "item": 5, "stars": 115, "cents": 230, "discount_pct": 8}
        session.add(
            Invoice(
                user_id=PLAYER, method="stars", status="delivered", expires_at=utc_now(), **pack
            )
        )
        await session.commit()


async def _wagered(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return (await Uow(session).antifraud.activity(PLAYER)).wagered_stars


async def _paid_items(web: TestClient) -> list[int]:
    page = await (await web.get("/api/wallet/history", headers=auth())).json()
    return [item["amount"] for item in page["items"] if item["kind"] == "chest_tries"]


async def test_the_tries_of_a_wins_chests_are_in_the_wager_and_the_history(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Only the bought ones count for the wager: two of the six were won."""
    body = await to_the_video(web, sessionmaker)
    await _bought(sessionmaker)
    before = await _wagered(sessionmaker)
    await give(sessionmaker, tries=(2, 5))
    assert (await pick(web, body["play_id"], "all")).status == 200
    assert await _wagered(sessionmaker) - before == 115 * 4 // 5
    assert await _paid_items(web) == [-TWO]


async def test_the_tries_of_a_sales_chests_are_in_the_wager_and_the_history(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    await _bought(sessionmaker)
    before = await _wagered(sessionmaker)
    assert await _paid_items(web) == []
    await give(sessionmaker, tries=(0, 5))
    assert (await _act(web, body["play_id"], "one", 1)).status == 200
    assert await _wagered(sessionmaker) - before == 115 * UNIT // 5
    assert await _paid_items(web) == [-UNIT]


async def test_an_offer_keeps_a_price_in_stars_for_the_code_before(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """That code charges it, should it run again: at 0 it gave the videos of open offers away."""
    body = await _won(web, sessionmaker)
    async with sessionmaker() as session:
        sale = await session.get(SaleChest, body["play_id"])
        assert sale is not None and (sale.price, sale.unit) == (FULL * 25, UNIT * 25)


async def test_a_wins_chests_keep_a_price_in_stars_too(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert (await chest_row(sessionmaker, body["play_id"])).price == TWO * 25
