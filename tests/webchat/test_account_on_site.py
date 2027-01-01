"""Tries are not bought from the account on the website, by a guest or by a player signed in there: the
session of a site is less than Telegram's word, and these stars can be taken out."""

import pytest
from aiohttp.test_utils import TestClient
from pydantic import SecretStr
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests, web_scope
from shop_bot.services.games import tries, tries_for_stars
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.pay_screen import payment_screen
from shop_bot.services.web_guests import Merged
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webchat.conftest import BUYER, SITE, WEB_USER, Web
from tests.webchat.test_takeover import _guest, _signed_in, _wcs


@pytest.fixture
def site_config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, webapp_url=SITE)


@pytest.mark.parametrize("who", ["guest", "buyer"])
async def test_a_site_session_is_not_offered_it_and_buys_nothing(
    site: TestClient, sessionmaker: async_sessionmaker, who: str
) -> None:
    await open_game(sessionmaker)
    session_ = (await _guest(site))[0] if who == "guest" else None
    session_ = session_ or await _signed_in(site, sessionmaker, BUYER)
    async with sessionmaker() as session:
        await Uow(session).settings.set(SWITCH, "1")
        await session.execute(update(User).values(game_stars=100, game_stars_out=100))
        await session.commit()
    resp = await site.post("/w/api/play", headers=_wcs(session_), json={"url": f"{SITE}/"})
    assert (resp.status, (await resp.json())["error"]) == (403, "telegram_only")
    stale = {"Authorization": "dcs web.7001.9999999999.nonce.1.sig"}
    assert (await site.get("/api/state", headers=stale)).status == 401
    body = {"count": 1, "price": 25, "method": "wallet", "request_id": "site-buy-0001"}
    resp = await site.post("/api/tries/buy", headers=stale, json=body)
    assert (resp.status, (await resp.json())["error"]) == (401, "unauthorized")
    telegram = await (await site.get("/api/state", headers=auth(PLAYER))).json()
    assert telegram["tries"]["account"] is True
    async with sessionmaker() as session:
        assert await Uow(session).wallet.move_by_request("site-buy-0001") is None


async def test_the_bots_screens_on_the_site_do_not_offer_it_either(
    web: Web, config: Settings, sessionmaker: async_sessionmaker
) -> None:
    """The same player, the same stars: in Telegram the way is there, on the site an old number of the
    button buys nothing."""
    config.cryptobot_token, config.cryptobot_api_base = SecretStr(CB_TOKEN), CB_API
    await web.driver.say(web.user(), "/start")
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(SWITCH, "1")
        await uow.wallet.change(WEB_USER, 500, "reelwin", 1)
        await uow.commit()
        there = await payment_screen(uow, config, None, WEB_USER, tries.KEY, 5)
        token = web_scope.WEB_USER.set(WEB_USER)
        try:
            here = await payment_screen(uow, config, None, WEB_USER, tries.KEY, 5)
        finally:
            web_scope.WEB_USER.reset(token)
    labels = [[b.text for row in screen.rows for b in row] for screen in (there, here)]
    assert labels[0][:2] == ["💰 Оплатить со счёта", "💲 Оплатить CryptoBot"]
    assert labels[1] == labels[0][1:]


async def test_a_guest_that_joins_an_account_changes_nothing_of_what_it_paid(
    sessionmaker: async_sessionmaker,
) -> None:
    """The account's own tries stay its own, those of the guest come beside them, and the stars of both
    are one account that buys on."""
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        player = await uow.users.get(PLAYER)
        assert player is not None
        player.game_stars = player.game_stars_out = 130
        await uow.commit()
        await tries_for_stars.buy(uow, PLAYER, 5, 122, "before-guest")
        guest_id = await web_guests.new_guest(uow)
        guest = await uow.users.get(guest_id)
        assert guest is not None
        guest.game_tries, guest.game_stars, guest.game_stars_out = 3, 20, 20
        await uow.commit()
        assert await web_guests.merge(uow, guest_id, PLAYER) is Merged.MOVED
        await uow.commit()
        await uow.refresh(player)
        assert (player.game_tries, player.account_tries, player.account_stars) == (8, 5, 122)
        assert (player.game_stars, player.game_stars_out) == (28, 28)
        await tries_for_stars.buy(uow, PLAYER, 1, 25, "after-guest")
        await uow.refresh(player)
        assert (player.game_tries, player.account_tries, player.game_stars_out) == (9, 6, 3)
        assert (await uow.antifraud.activity(PLAYER)).wagered_stars == 0
