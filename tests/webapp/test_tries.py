from collections.abc import AsyncIterator

import pytest
import respx
from aiogram import Bot
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import INVOICE_LINK, TEST_TOKEN, RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
async def paying(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, stars_bot: Bot
) -> AsyncIterator[TestClient]:
    """The Mini App with the Stars bot set up, so there is a way to pay."""
    async with TestClient(
        TestServer(build_app(config, sessionmaker, bot, StarsBot(bot=stars_bot)))
    ) as client:
        yield client


@pytest.fixture
async def both(
    sessionmaker: async_sessionmaker, bot: Bot, stars_bot: Bot
) -> AsyncIterator[TestClient]:
    """The Mini App with Stars and CryptoBot both set up."""
    config = Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
    )
    async with TestClient(
        TestServer(build_app(config, sessionmaker, bot, StarsBot(bot=stars_bot)))
    ) as client:
        yield client


async def _invoices(maker: async_sessionmaker) -> list[Invoice]:
    async with maker() as session:
        return list(await Uow(session).invoices.open_for(PLAYER))


async def test_buying_stars_opens_the_invoice_and_answers_with_its_link(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/tries/buy", headers=auth(), json={"count": 5, "method": "stars"})
    assert resp.status == 200
    assert await resp.json() == {"url": INVOICE_LINK, "method": "stars", "id": 1}
    (invoice,) = await _invoices(sessionmaker)
    assert (invoice.kind, invoice.item, invoice.method, invoice.stars) == (
        "game_tries",
        5,
        "stars",
        122,  # 3 % off five single ones
    )


async def test_the_pack_price_is_of_the_try_price_less_the_packs_percent(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", "40")
        await session.commit()
    await paying.post("/api/tries/buy", headers=auth(), json={"count": 10, "method": "stars"})
    (invoice,) = await _invoices(sessionmaker)
    assert invoice.stars == 380  # 5 % off ten of 40


@respx.mock
async def test_buying_with_cryptobot_answers_with_the_cryptobot_link(
    both: TestClient, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await open_game(sessionmaker)
    resp = await both.post(
        "/api/tries/buy", headers=auth(), json={"count": 1, "method": "cryptobot"}
    )
    assert resp.status == 200
    link = {"url": "https://t.me/CryptoBot?start=IV1", "method": "cryptobot", "id": 1}
    assert await resp.json() == link
    assert fake.create.call_count == 1
    (invoice,) = await _invoices(sessionmaker)
    assert (invoice.item, invoice.method) == (1, "cryptobot")


@respx.mock
@pytest.mark.usefixtures("new_game_on", "topup_on")  # the wallet's API is the new game's
async def test_topping_up_with_cryptobot_answers_with_the_cryptobot_link(
    both: TestClient, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await open_game(sessionmaker)
    resp = await both.post(
        "/api/wallet/topup", headers=auth(), json={"stars": 100, "method": "cryptobot"}
    )
    assert resp.status == 200
    assert await resp.json() == {"url": "https://t.me/CryptoBot?start=IV1", "id": 1}
    assert fake.create.call_count == 1
    (invoice,) = await _invoices(sessionmaker)
    assert (invoice.kind, invoice.item, invoice.method) == ("game_stars", 100, "cryptobot")


@pytest.mark.parametrize(
    "body",
    [
        {"count": 3, "method": "stars"},
        {"count": 0, "method": "stars"},
        {"count": "5", "method": "stars"},
        {"count": 5},
        {"count": 5, "method": 1},
        {"method": "stars"},
        {},
    ],
)
async def test_only_the_packs_can_be_bought_with_a_method(
    paying: TestClient, sessionmaker: async_sessionmaker, body: dict
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/tries/buy", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert await _invoices(sessionmaker) == []


async def test_an_unknown_method_is_a_notice(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post(
        "/api/tries/buy", headers=auth(), json={"count": 1, "method": "paypal"}
    )
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert await _invoices(sessionmaker) == []


async def test_a_method_that_is_off_is_a_notice(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("stars_enabled", "0")
        await session.commit()
    resp = await paying.post("/api/tries/buy", headers=auth(), json={"count": 1, "method": "stars"})
    assert resp.status == 400 and "звёздами временно недоступна" in (await resp.json())["message"]
    assert await _invoices(sessionmaker) == []


@pytest.mark.parametrize("method", ["stars", "cryptobot"])
async def test_without_a_way_to_pay_buying_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker, method: str
) -> None:
    await open_game(sessionmaker)  # no Stars bot and no CryptoBot in this app
    resp = await web.post("/api/tries/buy", headers=auth(), json={"count": 1, "method": method})
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert await _invoices(sessionmaker) == []


async def _methods(web: TestClient) -> list[str]:
    state = await (await web.get("/api/state", headers=auth())).json()
    return state["tries"]["methods"]


async def test_the_state_lists_the_payment_methods_that_are_on(
    web: TestClient, paying: TestClient, both: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    assert await _methods(web) == []
    assert await _methods(paying) == ["stars"]
    assert await _methods(both) == ["stars", "cryptobot"]
    async with sessionmaker() as session:
        await Uow(session).settings.set("stars_enabled", "0")
        await session.commit()
    assert await _methods(both) == ["cryptobot"]


async def test_the_reminder_is_switched_by_the_player(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["reminder"] == {"on": True, "enabled": True}
    resp = await web.post("/api/reminder", headers=auth(), json={"on": False})
    assert resp.status == 200 and await resp.json() == {"on": False}
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["reminder"]["on"] is False
    async with sessionmaker() as session:
        user = await Uow(session).users.get(PLAYER)
        assert user is not None and user.luck_reminder is False
        await Uow(session).settings.set("luck_reminder_enabled", "0")
        await session.commit()
    state = await (await web.get("/api/state", headers=auth())).json()
    assert state["reminder"] == {"on": False, "enabled": False}


@pytest.mark.parametrize("body", [{}, {"on": "yes"}, {"on": 1}])
async def test_a_malformed_reminder_switch_is_a_notice(web: TestClient, body: dict) -> None:
    resp = await web.post("/api/reminder", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"


async def _code(maker: async_sessionmaker, percent: int) -> None:
    async with maker() as session:
        session.add(PromoCode(code="TRIES", percent=percent, scopes=["game_tries"], active=True))
        await session.execute(update(User).where(User.id == PLAYER).values(promo_code="TRIES"))
        await session.commit()


async def _tries(web: TestClient) -> dict:
    return (await (await web.get("/api/state", headers=auth())).json())["tries"]


async def test_the_packs_show_the_price_the_invoice_asks(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The page names the price less a code (10 % at most) or the pack's own percent: never both off."""
    await open_game(sessionmaker)
    await _tries(paying)  # the player exists
    await _code(sessionmaker, 50)
    tries = await _tries(paying)
    shown = {pack["count"]: pack["stars"] for pack in tries["packs"]}
    assert (
        shown == {1: 23, 5: 113, 10: 225, 25: 563, 50: 1125, 100: 2250}
        and tries["price_stars"] == 25
    )
    await paying.post("/api/tries/buy", headers=auth(), json={"count": 5, "method": "stars"})
    (invoice,) = await _invoices(sessionmaker)
    assert invoice.stars == shown[5]


@pytest.mark.usefixtures("topup_on")
async def test_a_pack_that_costs_more_than_the_page_shows_is_not_billed(
    paying: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The price went up while the shop was open: the page reads the new one, the next tap pays it."""
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)  # the next tap is not «too often»
    await open_game(sessionmaker)

    async def buy(shown: int) -> ClientResponse:
        body = {"count": 5, "method": "stars", "price": shown}
        return await paying.post("/api/tries/buy", headers=auth(), json=body)

    resp = await buy(121)
    assert resp.status == 409 and (await resp.json())["error"] == "price_changed"
    assert await _invoices(sessionmaker) == []
    assert (await buy(122)).status == 200
    assert (await buy(122)).status == 400  # a second tap in a row opens no second invoice
    # stars are another purchase, and a withdrawal is none: neither waits for the tries
    topup = {"stars": 100, "method": "stars"}
    assert (await paying.post("/api/wallet/topup", headers=auth(), json=topup)).status == 200
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 0.0)
    assert (await buy(130)).status == 200  # cheaper now than shown


async def test_a_full_discount_gives_the_tries_at_once(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    before = (await _tries(paying))["balance"]
    await _code(sessionmaker, 100)
    body = {"count": 5, "method": "stars"}
    resp = await paying.post("/api/tries/buy", headers=auth(), json=body)
    assert resp.status == 200 and await resp.json() == {"url": "", "method": "stars"}
    tries = await _tries(paying)
    assert tries["balance"] == before + 5
    assert tries["packs"][0]["stars"] == 25  # the code was for one purchase
    assert await _invoices(sessionmaker) == []


async def test_no_tries_are_sold_while_the_game_is_closed(
    paying: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "0")
    await open_game(sessionmaker)
    resp = await paying.post("/api/tries/buy", headers=auth(), json={"count": 1, "method": "stars"})
    assert resp.status == 404 and await _invoices(sessionmaker) == []
