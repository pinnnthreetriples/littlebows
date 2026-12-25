"""/api/state reads the games, their tiers and prizes in a fixed number of queries, however many
there are: the page waits for this answer before it shows the lobby."""

from aiohttp.test_utils import TestClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import day_visits
from tests.webapp.conftest import auth, open_game

# Before: one query for the tiers of every game and one for the prizes of every tier (24 SELECTs for
# three games with three tiers, 14 for one game); now one each, however many there are.


async def _selects(web: TestClient, maker: async_sessionmaker) -> list[str]:
    """SELECTs one authenticated /api/state call runs (a first call registers the user, so the
    measured call is the second)."""
    assert (await web.get("/api/state", headers=auth())).status == 200
    await day_visits.drain()  # the day's first visit is written beside the answer, not in it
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
    return seen


async def _grow(maker: async_sessionmaker) -> None:
    """Every game is on and has two old tiers of its own; the pool gets several prizes."""
    async with maker() as session:
        uow = Uow(session)
        for game in await uow.games.games():
            game.enabled = True
            for _ in range(2):
                old = await uow.games.add_tier(game.id, "Ещё")
                await uow.games.add_prize(old.id, 1)
        pool = await uow.games.main_tier()
        for old in await uow.games.prizes(pool.id):
            await uow.games.delete_prize(old.id)
        for videos, weight in ((0, 2), (1, 3), (2, 2), (3, 1)):
            await uow.games.add_prize(pool.id, videos, weight)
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
    assert len(small) == len(big), "the number of queries must not grow with games and tiers"
    for table in ("game_tiers", "game_prizes"):
        assert sum(f"FROM {table}" in sql for sql in big) == 1, table


async def test_state_reads_its_settings_in_one_query(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The prices, the video price and the reminder switch: one query, not one per key."""
    await open_game(sessionmaker)
    settings = [sql for sql in await _selects(web, sessionmaker) if "FROM settings" in sql]
    assert sum(" IN " in sql for sql in settings) == 1
    assert len(settings) <= 2  # and the archive size check of video_starter.capacity
