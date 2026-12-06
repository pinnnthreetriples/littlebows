"""The Mini App opening counts as a first visit to «games» (a welcome button opens it directly)."""

from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.visits import SectionVisit
from tests.webapp.conftest import PLAYER, auth


async def _visits(maker: async_sessionmaker) -> list[str]:
    async with maker() as session:  # a fresh session: only what was committed is seen
        return list(
            await session.scalars(
                select(SectionVisit.section).where(SectionVisit.user_id == PLAYER)
            )
        )


async def test_state_records_the_games_visit_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    assert await _visits(sessionmaker) == []
    for _ in range(2):
        assert (await web.get("/api/state", headers=auth())).status == 200
    assert await _visits(sessionmaker) == ["games"]
