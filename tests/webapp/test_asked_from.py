"""What the page tells the owner's statistics: the screen an invoice is asked for from, and why the
stars could not be taken out."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.play_draws import GameRefusal
from shop_bot.services.games import withdraw
from tests.webapp.conftest import ADMIN, auth, open_game
from tests.webapp.deck_helpers import give
from tests.webapp.test_tries import paying, stars_bot
from tests.webapp.withdraw_helpers import MIN, deposit, ready, take

__all__ = ["paying", "stars_bot"]
pytestmark = pytest.mark.usefixtures("new_game_on")


async def _places(maker: async_sessionmaker) -> list[str | None]:
    async with maker() as session:
        return list(await session.scalars(select(Invoice.place).order_by(Invoice.id)))


async def _refusals(maker: async_sessionmaker) -> dict[tuple[str, str], int]:
    async with maker() as session:
        rows = await session.scalars(select(GameRefusal))
        return {(row.game, row.reason): row.count for row in rows}


@pytest.mark.usefixtures("topup_on")
async def test_an_invoice_keeps_the_first_screen_it_was_asked_from(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)

    async def buy(count: int, **more: object) -> None:
        body = {"count": count, "method": "stars", **more}
        resp = await paying.post("/api/tries/buy", headers=auth(), json=body)
        assert resp.status == 200

    await buy(5, place="sapper")
    await buy(5, place="wheel")  # the same invoice, shown again
    await buy(10, place="<b>made up</b>")
    assert await _places(sessionmaker) == ["sapper", None]
    body = {"stars": 100, "method": "stars", "place": "profile"}
    resp = await paying.post("/api/wallet/topup", headers=auth(), json=body)
    assert resp.status == 200
    assert (await _places(sessionmaker))[-1] == "profile"


async def test_a_refused_withdrawal_is_counted_by_its_reason(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    resp = await take(web)
    assert (resp.status, (await resp.json())["error"]) == (400, "below_min")
    await give(sessionmaker, keys=1, stars=MIN)
    assert (await (await take(web)).json())["error"] == "deposit_required"
    await deposit(sessionmaker, stars=50)
    assert (await (await take(web)).json())["error"] == "wager_required"
    counted = {
        ("withdraw", "below_min"): 1,
        ("withdraw", "deposit_required"): 1,
        ("withdraw", "wager_required"): 1,
    }
    assert await _refusals(sessionmaker) == counted
    # An admin's own check is not counted.
    resp = await web.post(
        "/api/withdraw", headers=auth(ADMIN), json={"request_id": "wd-req-admin1"}
    )
    assert resp.status == 400 and await _refusals(sessionmaker) == counted

    async def broken(*_: object) -> None:
        raise RuntimeError("the database is away")

    monkeypatch.setattr(withdraw, "withdraw", broken)
    assert (await take(web)).status == 500
    assert await _refusals(sessionmaker) == counted | {("withdraw", "failed"): 1}


async def test_a_withdrawal_that_went_through_is_no_refusal(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await ready(sessionmaker, stars=MIN)
    resp = await take(web)
    refused = await _refusals(sessionmaker)
    assert refused == ({} if resp.status == 200 else {("withdraw", "wager_required"): 1})
