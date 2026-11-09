"""The Mini App's admin API asks the same `is_admin` as the bot: ADMIN_IDS plus the admins added in
the bot, and a removed admin loses the editor at once."""

from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from tests.webapp.conftest import ADMIN, PLAYER, auth

CO_ADMIN = 9100


async def _editor_status(web: TestClient, user_id: int) -> int:
    return (await web.get("/api/admin/editor", headers=auth(user_id))).status


async def _state_admin_flag(web: TestClient, user_id: int) -> bool:
    resp = await web.get("/api/state", headers=auth(user_id))
    assert resp.status == 200
    return (await resp.json())["admin"]


async def test_an_admin_added_in_the_bot_gets_the_editor_and_loses_it_when_removed(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    assert await _editor_status(web, CO_ADMIN) == 403  # a new Telegram user is no admin
    async with sessionmaker() as session:
        user, _ = await Uow(session).users.touch(CO_ADMIN, None, "Админ", None)
        user.captcha_verified = True
        await session.commit()
    assert await _state_admin_flag(web, CO_ADMIN) is False
    async with sessionmaker() as session:
        uow = Uow(session)
        await admins.add(uow, config, ADMIN, CO_ADMIN)
        await uow.commit()
    assert await _editor_status(web, CO_ADMIN) == 200
    assert await _state_admin_flag(web, CO_ADMIN) is True
    assert await _editor_status(web, ADMIN) == 200  # the admin of .env is still one
    async with sessionmaker() as session:
        uow = Uow(session)
        await admins.remove(uow, config, ADMIN, CO_ADMIN)
        await uow.commit()
    assert await _editor_status(web, CO_ADMIN) == 403
    assert await _state_admin_flag(web, CO_ADMIN) is False


async def test_a_player_who_is_not_an_admin_is_refused(web: TestClient) -> None:
    assert await _editor_status(web, PLAYER) == 403


async def test_a_blocked_player_is_refused_but_a_blocked_admin_is_not_locked_out(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    assert await _editor_status(web, ADMIN) == 200  # makes the admin's own record
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(PLAYER, None, "Анна", None)
        await uow.users.set_banned(PLAYER, True)
        await uow.users.set_banned(ADMIN, True)
        await uow.commit()
    resp = await web.get("/api/state", headers=auth(PLAYER))
    assert resp.status == 403 and (await resp.json())["error"] == "blocked"
    assert await _editor_status(web, ADMIN) == 200
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.set_banned(PLAYER, False)
        await uow.commit()
    assert (await web.get("/api/state", headers=auth(PLAYER))).status == 200
