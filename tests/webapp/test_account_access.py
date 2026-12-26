"""Who may buy tries from the account and when: a Telegram account, while the owner has this way to pay
on and the game is open. The site: tests/webchat/test_account_on_site.py."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games.tries_for_stars import SWITCH, buy, offered
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.web_scope import WEB_USER
from tests.webapp.account_helpers import DONE, accounts, buyer
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _set(maker: async_sessionmaker, key: str, value: str) -> None:
    async with maker() as session:
        await Uow(session).settings.set(key, value)
        await session.commit()


async def _account(web: TestClient) -> bool:
    state = await (await web.get("/api/state", headers=auth())).json()
    return state["tries"]["account"]


async def test_the_owner_switches_it_off_and_an_open_page_is_told(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=100)
    assert await _account(web) is True  # on until he turns it off
    press = buyer(web)
    assert await press(1, 25, "before-off-1") == DONE
    await _set(sessionmaker, SWITCH, "0")
    assert await _account(web) is False
    status, body = await press(1, 25)
    assert (status, body["error"]) == (409, "account_off")
    assert body["message"].startswith("Оплата со счёта сейчас недоступна.")
    assert await press(1, 25, "before-off-1") == DONE  # paid before: the lost answer comes
    assert await accounts(sessionmaker) == (1, 0, 0, 75)
    await _set(sessionmaker, SWITCH, "1")
    assert await press(1, 25) == DONE


async def test_a_banned_player_buys_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=100)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.set_banned(PLAYER, True)
        await uow.commit()
    assert (await buyer(web)(1, 25))[0] == 403
    assert await accounts(sessionmaker) == (0, 0, 0, 100)


async def test_nothing_is_sold_while_the_game_is_closed(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=100)
    monkeypatch.setitem(settings.DEFAULTS, new_game.SWITCH, "0")
    resp = await web.post(
        "/api/tries/buy",
        headers=auth(),
        json={"count": 1, "price": 25, "method": "wallet", "request_id": "closed-req-1"},
    )
    assert resp.status == 404
    assert await accounts(sessionmaker) == (0, 0, 0, 100)


async def test_the_site_is_refused_whatever_asked_for_it(sessionmaker: async_sessionmaker) -> None:
    """The bot's own screens in the web chat, and a guest: not only the way in is watched."""
    await open_game(sessionmaker)
    await give(sessionmaker, stars=100)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await offered(uow, PLAYER)
        assert not await offered(uow, GUEST_MIN + 5)
        token = WEB_USER.set(PLAYER)
        try:
            assert not await offered(uow, PLAYER)
            with pytest.raises(Exception, match="Оплата со счёта"):
                await buy(uow, PLAYER, 1, 25, "web-chat-req")
        finally:
            WEB_USER.reset(token)
    assert await accounts(sessionmaker) == (0, 0, 0, 100)
