"""The game's state answers in the player's language: `lang` for the page's own dictionaries and the
games' names; a name the owner typed stays his."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.sapper_on import sapper_on
from tests.webapp.conftest import PLAYER, auth


async def _player(maker: async_sessionmaker, lang: str | None) -> None:
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER, first_name="Анна", lang=lang))
        await uow.commit()


async def _state(web: TestClient) -> dict:
    return await (await web.get("/api/state", headers=auth())).json()


async def test_the_games_are_named_in_the_players_language(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "de")
    async with sessionmaker() as session:
        await sapper_on(Uow(session))
        await session.commit()
    body = await _state(web)
    assert body["lang"] == "de"
    assert {g["kind"]: g["title"] for g in body["games"]} == {
        "wheel": "Glücksrad", "dice": "Würfel", "mines": "Minesweeper",
    }  # fmt: skip


async def test_russian_players_get_the_names_as_written(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "ru")
    body = await _state(web)
    assert body["lang"] == "ru"
    assert body["games"][0]["title"] == "Колесо удачи"


async def test_a_game_the_owner_renamed_keeps_his_name_in_every_language(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "de")
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.title = "Рулетка"
        await uow.commit()
    assert (await _state(web))["games"][0]["title"] == "Рулетка"


async def test_a_stored_language_nobody_speaks_reads_as_the_base(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _player(sessionmaker, "xx")
    body = await _state(web)
    assert body["lang"] == "ru"
    assert body["games"][0]["title"] == "Колесо удачи"
