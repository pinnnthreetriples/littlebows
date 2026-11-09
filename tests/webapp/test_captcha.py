import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game


@pytest.mark.parametrize("registered", [False, True])
async def test_unverified_identity_cannot_play_buy_or_read_api(
    web: TestClient, sessionmaker: async_sessionmaker, registered: bool
) -> None:
    uid = 81234
    game, _ = await open_game(sessionmaker)
    if registered:
        async with sessionmaker() as session:
            await Uow(session).users.touch(uid, None, "Новый", None)
            await session.commit()
    requests = [
        ("GET", "/api/state", None),
        ("GET", "/api/plays/last", None),
        ("POST", "/api/play", {"game_id": game, "request_id": "bypass-captcha"}),
        ("POST", "/api/play/shown", {"order_id": 1}),
        ("POST", "/api/tries/buy", {"count": 10}),
        ("POST", "/api/reminder", {"on": True}),
    ]
    for method, path, body in requests:
        response = await web.request(method, path, headers=auth(uid), json=body)
        assert response.status == 403
        assert (await response.json())["error"] == "captcha_required"


async def test_solving_captcha_unlocks_existing_init_data(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        user = await uow.users.get(PLAYER)
        assert user is not None
        user.captcha_verified = False
        await uow.captcha.challenge(PLAYER, "37294", utc_now())
        await uow.commit()
    assert (await web.get("/api/state", headers=auth())).status == 403
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.captcha.answer(PLAYER, "37294", utc_now())
        await uow.commit()
    assert (await web.get("/api/state", headers=auth())).status == 200
