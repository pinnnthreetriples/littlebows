"""The owner's editor shows what the players' wheel does: a sector the archive cannot pay out is
hidden and takes no chance, and a game with nothing worth opening is marked closed."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.test_admin import _wheel


async def _with_try(maker: async_sessionmaker, tier_id: int, weight: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.games.add_prize(tier_id, 0, weight, tries_count=1)
        await uow.commit()


async def _players_wheel(web: TestClient) -> list[dict]:
    state = await (await web.get("/api/state", headers=auth(PLAYER))).json()
    tiers = next(g for g in state["games"] if g["kind"] == "wheel")["tiers"]
    return tiers[0]["prizes"] if tiers else []


def _chances(prizes: list[dict]) -> list[tuple[int, float]]:
    return [(p["id"], round(p["chance"], 9)) for p in prizes]


async def test_an_empty_archive_leaves_chances_to_the_empty_and_try_sectors_only(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    _, tier_id = await open_game(sessionmaker, prizes=((0, 50), (2, 30)), links=0)
    await _with_try(sessionmaker, tier_id, 20)
    wheel = await _wheel(web)
    assert wheel["stock"] == 0
    by_kind = {(p["videos"], p["tries"]): p for p in wheel["prizes"]}
    assert by_kind[(2, 0)]["active"] is False and by_kind[(2, 0)]["chance"] == 0
    assert by_kind[(0, 0)]["active"] is True and by_kind[(0, 0)]["chance"] == 50 / 70
    assert by_kind[(0, 1)]["active"] is True and by_kind[(0, 1)]["chance"] == 20 / 70
    assert wheel["playable"] is False
    assert await _players_wheel(web) == []  # the players do not see the game at all


async def test_a_sector_of_exactly_the_stock_still_drops(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((0, 10), (2, 10), (3, 30)), links=2)
    wheel = await _wheel(web)
    chance = {p["videos"]: (p["active"], p["chance"]) for p in wheel["prizes"]}
    assert chance == {0: (True, 0.5), 2: (True, 0.5), 3: (False, 0)}
    assert wheel["playable"] is True
    assert _chances(wheel["prizes"][:2]) == _chances(await _players_wheel(web))


async def test_a_try_sector_stays_among_the_hidden_video_ones(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    _, tier_id = await open_game(sessionmaker, prizes=((1, 10), (5, 40), (8, 40)), links=1)
    await _with_try(sessionmaker, tier_id, 10)
    wheel = await _wheel(web)
    shown = [p for p in wheel["prizes"] if p["active"]]
    assert [(p["videos"], p["tries"]) for p in shown] == [(1, 0), (0, 1)]
    assert [p["chance"] for p in shown] == [0.5, 0.5]
    assert [p["videos"] for p in wheel["prizes"] if not p["active"]] == [5, 8]
    assert _chances(shown) == _chances(await _players_wheel(web))


async def test_a_game_of_tries_and_empty_sectors_alone_is_not_playable(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, prizes=((0, 10), (3, 10)), links=2)
    wheel = await _wheel(web)
    assert wheel["playable"] is False and wheel["stock"] == 2
    assert await _players_wheel(web) == []
