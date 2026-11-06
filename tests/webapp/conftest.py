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
from shop_bot.repos.uow import Uow
from shop_bot.webapp.server import build_app
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN
from tests.handlers.harness import TEST_TOKEN, RecordingSession

PLAYER = 7001
LINKS = [f"https://mega.nz/{n}" for n in range(1, 11)]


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
        cryptobot_token=CB_TOKEN,
        cryptobot_api_base=CB_API,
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
    async with TestClient(TestServer(build_app(config, sessionmaker, bot, None))) as client:
        yield client


async def open_game(
    maker: async_sessionmaker,
    kind: str = "wheel",
    prizes: tuple[tuple[int, int], ...] = ((1, 3), (2, 1)),
    free_videos: int | None = None,
    balance: int | None = 1000,
    links: int = 10,
) -> tuple[int, int]:
    """Enables the game with (videos, weight) prizes in its first tier, puts `links` videos in the
    archive and gives the player `balance`. Returns (game id, first tier id)."""
    async with maker() as session:
        uow = Uow(session)
        if balance is not None:
            uow.add(User(id=PLAYER, first_name="Анна", balance_cents=balance))
        game = await uow.games.game_by_kind(kind)
        assert game is not None
        game.enabled, game.free_videos = True, free_videos
        await uow.videos.add_links(LINKS[:links])
        (tier, *_) = await uow.games.tiers(game.id)
        for videos, weight in prizes:
            await uow.games.add_prize(tier.id, videos, weight)
        await uow.commit()
        return game.id, tier.id
