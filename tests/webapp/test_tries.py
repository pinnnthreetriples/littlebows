from collections.abc import AsyncIterator

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.methods import GetMe
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.webapp import api
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.webapp.conftest import PLAYER, auth, open_game


@pytest.fixture
async def stars_bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
async def paying(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot, stars_bot: Bot
) -> AsyncIterator[TestClient]:
    """The Mini App with the Stars bot set up, so the payment screen has a way to pay."""
    async with TestClient(TestServer(build_app(config, sessionmaker, bot, stars_bot))) as client:
        yield client


def _sent(bot: Bot) -> list:
    assert isinstance(bot.session, RecordingSession)
    return [c for c in bot.session.calls if type(c).__name__ in ("SendMessage", "EditMessageText")]


async def test_buy_tries_puts_the_payment_screen_in_the_chat(
    paying: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/tries/buy", headers=auth(), json={"count": 5})
    assert resp.status == 200 and await resp.json() == {"sent": True}
    (message,) = _sent(bot)
    assert message.chat_id == PLAYER
    assert "Попытки в играх: 5" in message.text and "⭐ 125" in message.text
    buttons = [b.text for row in message.reply_markup.inline_keyboard for b in row]
    assert "⭐ Оплатить звёздами" in buttons and "🏷 Ввести промокод" in buttons


async def test_the_pack_price_is_the_try_price_times_the_count(
    paying: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", "40")
        await session.commit()
    await paying.post("/api/tries/buy", headers=auth(), json={"count": 10})
    assert "⭐ 400" in _sent(bot)[0].text


@pytest.mark.parametrize("body", [{"count": 3}, {"count": 0}, {"count": "5"}, {}])
async def test_only_the_packs_can_be_bought(
    paying: TestClient, sessionmaker: async_sessionmaker, bot: Bot, body: dict
) -> None:
    await open_game(sessionmaker)
    resp = await paying.post("/api/tries/buy", headers=auth(), json=body)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert _sent(bot) == []


async def test_without_a_way_to_pay_buying_is_a_notice(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)  # no Stars bot and no CryptoBot in this app
    resp = await web.post("/api/tries/buy", headers=auth(), json={"count": 1})
    assert resp.status == 400 and "Оплата сейчас недоступна" in (await resp.json())["message"]
    assert _sent(bot) == []


async def test_a_chat_that_cannot_be_reached_is_a_notice(
    paying: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await open_game(sessionmaker)

    async def unreachable(*_args: object) -> None:
        raise TelegramAPIError(method=GetMe(), message="chat not found")

    monkeypatch.setattr(api, "put_screen", unreachable)
    resp = await paying.post("/api/tries/buy", headers=auth(), json={"count": 1})
    assert resp.status == 400 and "/start" in (await resp.json())["message"]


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
