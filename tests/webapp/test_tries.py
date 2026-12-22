from collections.abc import AsyncIterator

import pytest
import respx
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import INVOICE_LINK, TEST_TOKEN, RecordingSession
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game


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
    assert await resp.json() == {"url": INVOICE_LINK, "method": "stars"}
    (invoice,) = await _invoices(sessionmaker)
    assert (invoice.kind, invoice.item, invoice.method, invoice.stars) == (
        "game_tries",
        5,
        "stars",
        125,
    )


@pytest.mark.parametrize(("told", "kept"), [("sapper", "sapper"), ("Анна", None), (5, None)])
async def test_the_invoice_remembers_the_screen_it_was_asked_on(
    paying: TestClient, sessionmaker: async_sessionmaker, told: object, kept: str | None
) -> None:
    await open_game(sessionmaker)
    body = {"count": 5, "method": "stars", "from": told}
    assert (await paying.post("/api/tries/buy", headers=auth(), json=body)).status == 200
    (invoice,) = await _invoices(sessionmaker)
    assert invoice.origin == kept


async def test_the_pack_price_is_the_try_price_times_the_count(
    paying: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", "40")
        await session.commit()
    await paying.post("/api/tries/buy", headers=auth(), json={"count": 10, "method": "stars"})
    (invoice,) = await _invoices(sessionmaker)
    assert invoice.stars == 400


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
    assert await resp.json() == {"url": "https://t.me/CryptoBot?start=IV1", "method": "cryptobot"}
    assert fake.create.call_count == 1
    (invoice,) = await _invoices(sessionmaker)
    assert (invoice.item, invoice.method) == (1, "cryptobot")


@respx.mock
@pytest.mark.usefixtures("new_game_on")  # the wallet's API is the new game's
async def test_topping_up_with_cryptobot_answers_with_the_cryptobot_link(
    both: TestClient, sessionmaker: async_sessionmaker
) -> None:
    fake = FakeCryptoBot()
    await open_game(sessionmaker)
    resp = await both.post(
        "/api/wallet/topup", headers=auth(), json={"stars": 100, "method": "cryptobot"}
    )
    assert resp.status == 200
    assert await resp.json() == {"url": "https://t.me/CryptoBot?start=IV1"}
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
