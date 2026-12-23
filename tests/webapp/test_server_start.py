"""The web server that cannot start leaves the bot without its site, never without the bot
(webapp/server.py `start_webapp`): main.run() gets None and goes on to the polling."""

import logging

import pytest
from aiogram import Bot, Dispatcher
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.webapp import server


@pytest.fixture
def on_any_port(config: Settings) -> Settings:
    config.webapp_url, config.webapp_host, config.webapp_port = "https://shop.test", "127.0.0.1", 0
    return config


async def test_a_site_that_cannot_be_built_does_not_stop_the_bot(
    on_any_port: Settings,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def broken(*_: object) -> None:
        raise FileNotFoundError("a page's file is missing")

    monkeypatch.setattr(server.web_chat, "install", broken)
    assert await server.start_webapp(on_any_port, sessionmaker, bot, None, Dispatcher()) is None
    assert [r.levelno for r in caplog.records if "cannot be built" in r.message] == [logging.ERROR]


async def test_a_site_that_fails_while_starting_is_cleaned_up(
    on_any_port: Settings,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    closed: list[bool] = []

    async def kept(_app: web.Application):
        yield
        closed.append(True)

    async def broken(_app: web.Application) -> None:
        raise RuntimeError("the chat's store does not open")

    real = server.build_app

    def build(*args: object) -> web.Application:
        app = real(*args)  # type: ignore[arg-type]
        app.cleanup_ctx.append(kept)
        app.on_startup.append(broken)
        return app

    monkeypatch.setattr(server, "build_app", build)
    assert await server.start_webapp(on_any_port, sessionmaker, bot) is None
    assert closed == [True]
    assert [r.levelno for r in caplog.records if "cannot start" in r.message] == [logging.ERROR]


async def test_a_healthy_site_starts(
    on_any_port: Settings, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    runner = await server.start_webapp(on_any_port, sessionmaker, bot)
    assert runner is not None
    await runner.cleanup()
