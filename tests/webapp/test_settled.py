"""`settled` in GET /api/state: the game's own invoices that are paid and given. The page waits for its
invoice there (src/screens/sheets/flows.ts), not for the numbers: what came may be spent by then."""

from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")
OTHER = 7002


def _invoice(
    number: int, status: str = "delivered", kind: str = "game_stars", user_id: int = PLAYER
) -> Invoice:
    return Invoice(
        id=number,
        user_id=user_id,
        method="stars",
        kind=kind,
        item=5,
        cents=100,
        stars=50,
        status=status,
        expires_at=utc_now() + timedelta(hours=1),
    )


async def _settled(web: TestClient) -> list[int]:
    resp = await web.get("/api/state", headers=auth())
    assert resp.status == 200, await resp.text()
    return (await resp.json())["settled"]


async def test_only_the_players_own_paid_and_given_invoices_of_the_game_newest_first(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert await _settled(web) == []
    async with sessionmaker() as session:
        session.add_all(
            [
                _invoice(1),
                _invoice(2, kind="game_tries"),
                _invoice(3, status="created"),
                _invoice(4, status="delivering"),
                _invoice(5, status="refunded"),
                _invoice(6, kind="videos"),
                _invoice(7, user_id=OTHER),
            ]
        )
        await session.commit()
    assert await _settled(web) == [2, 1]


async def test_the_last_ten(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        session.add_all([_invoice(number) for number in range(1, 13)])
        await session.commit()
    assert await _settled(web) == list(range(12, 2, -1))
