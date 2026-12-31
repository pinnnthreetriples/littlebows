import asyncio
import hashlib
import hmac
import json
import time
from collections.abc import AsyncIterator
from urllib.parse import urlencode

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import User
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services import locks, user_admin
from shop_bot.services import videos as video_service
from shop_bot.services.games import play
from shop_bot.services.games.new_game import SWITCH
from shop_bot.services.games.reels import spin
from shop_bot.services.games.streak import ENABLED
from shop_bot.webapp import api
from shop_bot.webapp.server import build_app
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.limits_off import limits_off
from tests.video_stock import stock

PLAYER = 7001
ADMIN = 9001
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


@pytest.fixture(autouse=True)
def purchase_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    """Contention binds an asyncio.Lock to its loop. Share one real lock across all requests
    and services in this test, never with a previous test's closed loop on the same worker."""
    lock = asyncio.Lock()
    for module in (locks, play, spin, user_admin, video_service):
        monkeypatch.setattr(module, "buy_lock", lock)


@pytest.fixture(autouse=True)
def prize_goes_out_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    """A won prize waits for the page to show it; these tests do not wait (test_play checks it)."""
    monkeypatch.setattr(api, "REVEAL_WAIT", 0.0)


@pytest.fixture
def new_game_on(monkeypatch: pytest.MonkeyPatch) -> None:
    """The owner has turned the new game on for the players (test_new_game.py checks it off)."""
    monkeypatch.setitem(settings.DEFAULTS, SWITCH, "1")


@pytest.fixture
def no_streak(monkeypatch: pytest.MonkeyPatch) -> None:
    """No gifts for days in a row: a free play leaves the stars and their ledger alone."""
    monkeypatch.setitem(settings.DEFAULTS, ENABLED, "0")


def init_data(
    user_id: int = PLAYER,
    token: str = TEST_TOKEN,
    auth_date: int | None = None,
    first_name: str = "Анна",
) -> str:
    """What Telegram gives the Mini App: the fields and the HMAC the bot token signs."""
    fields = {
        "auth_date": str(int(time.time()) if auth_date is None else auth_date),
        "query_id": "AAH",
        "user": json.dumps({"id": user_id, "first_name": first_name, "language_code": "ru"}),
    }
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def auth(user_id: int = PLAYER) -> dict[str, str]:
    return {"Authorization": f"tma {init_data(user_id)}"}


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
    )


@pytest.fixture
async def bot() -> AsyncIterator[Bot]:
    bot = Bot(TEST_TOKEN, session=RecordingSession())
    yield bot
    await bot.session.close()


@pytest.fixture
async def web(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> AsyncIterator[TestClient]:
    async with TestClient(TestServer(build_app(config, sessionmaker, bot))) as client:
        yield client


async def open_game(
    maker: async_sessionmaker,
    kind: str = "wheel",
    prizes: tuple[tuple[int, int], ...] = ((1, 3), (2, 1)),
    tries: int = 0,
    links: int = 10,
) -> tuple[int, int]:
    """Enables the game with exactly these (videos, weight) prizes in the pool every game shares,
    gives the player `tries` bought tries and puts `links` videos in the archive. Returns
    (game id, tier id)."""
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=PLAYER, first_name="Анна", game_tries=tries))
        await limits_off(uow)
        game = await uow.games.game_by_kind(kind)
        assert game is not None
        game.enabled = True
        await stock(uow, LINKS[:links])
        tier = await uow.games.main_tier()
        for old in await uow.games.prizes(tier.id):
            await uow.games.delete_prize(old.id)
        for videos, weight in prizes:
            await uow.games.add_prize(tier.id, videos, weight)
        await uow.commit()
        return game.id, tier.id
