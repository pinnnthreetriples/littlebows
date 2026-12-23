from aiogram import Bot, Dispatcher
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp.server import build_app

LOOPS = {"jobs": True, "videos": True}  # just started; test_health_loops.py checks them


async def test_healthy_only_while_the_bot_polls(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    dp = Dispatcher()
    async with TestClient(TestServer(build_app(config, sessionmaker, bot, dp=dp))) as web:
        before = await web.get("/healthz")
        assert before.status == 503
        assert await before.json() == {
            "ok": False,
            "db": True,
            "bot": False,
            "stars": True,
            **LOOPS,
        }

        await dp.emit_startup()
        up = await web.get("/healthz")
        assert up.status == 200
        assert await up.json() == {"ok": True, "db": True, "bot": True, "stars": True, **LOOPS}
        assert up.headers["Cache-Control"] == "no-store"

        await dp.emit_shutdown()
        assert (await web.get("/healthz")).status == 503


async def test_a_stars_bot_that_does_not_listen_is_not_healthy(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    dp, stars = Dispatcher(), StarsBot(bot=bot)
    async with TestClient(TestServer(build_app(config, sessionmaker, bot, stars, dp))) as web:
        await dp.emit_startup()
        assert (await web.get("/healthz")).status == 200
        stars.silent.add(bot.id)
        down = await web.get("/healthz")
        assert down.status == 503
        assert await down.json() == {"ok": False, "db": True, "bot": True, "stars": False, **LOOPS}


async def test_a_broken_database_is_not_healthy(config: Settings, bot: Bot) -> None:
    class Broken:
        async def __aenter__(self):
            raise OperationalError("SELECT 1", {}, Exception("disk I/O error"))

        async def __aexit__(self, *exc: object) -> None:
            return None

    dp = Dispatcher()
    app = build_app(config, lambda: Broken(), bot, dp=dp)  # type: ignore[arg-type]
    async with TestClient(TestServer(app)) as web:
        await dp.emit_startup()
        answer = await web.get("/healthz")
        assert answer.status == 503
        assert await answer.json() == {
            "ok": False,
            "db": False,
            "bot": True,
            "stars": True,
            **LOOPS,
        }


async def test_without_a_dispatcher_the_bot_part_is_never_up(web: TestClient) -> None:
    assert (await web.get("/healthz")).status == 503
