"""/api/state reads the games, their tiers and prizes in a fixed number of queries, however many
there are: the page waits for this answer before it shows the lobby."""

from aiohttp.test_utils import TestClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.webapp.conftest import auth, open_game

MAX_SELECTS = 11  # measured: 14 for one game, 24 for three games with three tiers before


async def _selects(web: TestClient, maker: async_sessionmaker) -> int:
    """SELECTs one authenticated /api/state call runs (a first call registers the user, so the
    measured call is the second)."""
    assert (await web.get("/api/state", headers=auth())).status == 200
    seen: list[str] = []

    def record(_connection, _cursor, statement, _parameters, _context, _many) -> None:
        if statement.lstrip().upper().startswith("SELECT"):
            seen.append(statement)

    engine = maker.kw["bind"].sync_engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        assert (await web.get("/api/state", headers=auth())).status == 200
    finally:
        event.remove(engine, "before_cursor_execute", record)
    return len(seen)


async def _grow(maker: async_sessionmaker) -> None:
    """Every game gets three tiers with several prizes each."""
    async with maker() as session:
        uow = Uow(session)
        for game in await uow.games.games():
            game.enabled = True
            while len(await uow.games.tiers(game.id)) < 3:
                await uow.games.add_tier(game.id, "Ещё")
            for tier in await uow.games.tiers(game.id):
                for old in await uow.games.prizes(tier.id):
                    await uow.games.delete_prize(old.id)
                for videos, weight in ((0, 2), (1, 3), (2, 2), (3, 1)):
                    await uow.games.add_prize(tier.id, videos, weight)
        await uow.commit()


async def test_state_runs_a_fixed_number_of_selects(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:  # one game, one tier
        uow = Uow(session)
        for game in await uow.games.games():
            game.enabled = game.kind == "wheel"
        await uow.commit()
    small = await _selects(web, sessionmaker)
    await _grow(sessionmaker)
    big = await _selects(web, sessionmaker)
    print(f"selects: small={small} big={big}")
    assert small == big, "the number of queries must not grow with games, tiers and prizes"
    assert big <= MAX_SELECTS
