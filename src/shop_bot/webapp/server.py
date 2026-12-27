"""Starts the Mini App's web server beside the bot; a failure here never stops the bot."""

import asyncio
import logging
from collections import OrderedDict

from aiogram import Bot, Dispatcher
from aiohttp import web
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.services.stars_bot import StarsBot
from shop_bot.webapp import (
    admin_api,
    admin_deleter,
    admin_economy,
    admin_peeks,
    admin_practice,
    admin_reels,
    admin_room,
    admin_scenarios,
    admin_set,
    api,
    api_gifts,
    api_pay,
    api_reels,
    api_room,
    api_withdraw,
    events,
    health,
    next_game,
    owner_js,
    peek_files,
    photo,
    static_files,
    timing,
    tunnel,
)
from shop_bot.webapp.keys import (
    BOT,
    CONFIG,
    MAKER,
    PHOTO_CACHE,
    REVEALS,
    STARS,
    TASKS,
)
from shop_bot.webapp.middleware import api_guard
from shop_bot.webchat import setup as web_chat

logger = logging.getLogger(__name__)


async def _finish_deliveries(app: web.Application) -> None:
    for shown in app[REVEALS].values():  # stopping: the waiting prizes go out now
        shown.set()
    await asyncio.gather(*app[TASKS], return_exceptions=True)


def build_app(
    config: Settings,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    stars: StarsBot | None = None,
    dp: Dispatcher | None = None,
) -> web.Application:
    """`dp` is the shop bot's dispatcher: with it the web version of the bot (/w/) is on."""
    app = web.Application(middlewares=[timing.timed, api_guard])
    timing.install(app)
    app[CONFIG], app[MAKER], app[BOT], app[TASKS] = config, sessionmaker, bot, set()
    app[REVEALS] = {}
    app[PHOTO_CACHE] = OrderedDict()
    app[STARS] = stars or StarsBot()
    api.add_routes(app)
    api_room.add_routes(app)
    api_pay.add_routes(app)
    api_withdraw.add_routes(app)
    api_gifts.add_routes(app)
    api_reels.add_routes(app)
    admin_api.add_routes(app)
    admin_room.add_routes(app)
    admin_economy.add_routes(app)
    admin_peeks.add_routes(app)
    admin_deleter.add_routes(app)
    admin_reels.add_routes(app)
    admin_practice.add_routes(app)
    admin_scenarios.add_routes(app)
    admin_set.add_routes(app)
    owner_js.add_routes(app)
    photo.add_routes(app)
    peek_files.add_routes(app)
    health.add_routes(app, dp)
    tunnel.add_routes(app)
    events.add_routes(app)
    if dp is not None:
        web_chat.install(app, config, dp, bot)
    next_game.add_routes(app)
    app.on_response_prepare.append(static_files.add_headers)
    app.on_cleanup.append(_finish_deliveries)
    return app


async def start_webapp(
    config: Settings,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    stars: StarsBot | None = None,
    dp: Dispatcher | None = None,
) -> web.AppRunner | None:
    """The running server (stop it with `cleanup()`), or None when it is not configured, does not
    start or the port is taken."""
    if not config.webapp_url:
        logger.warning("WEBAPP_URL is not set: the games Mini App server is not started")
        return None
    try:
        runner = web.AppRunner(build_app(config, sessionmaker, bot, stars, dp), access_log=None)
    except Exception:  # a page's file is missing, a route is wrong: the shop still takes orders
        logger.exception("Mini App server cannot be built: the bot runs without it")
        return None
    try:
        await runner.setup()
    except Exception:
        logger.exception("Mini App server cannot start: the bot runs without it")
        await runner.cleanup()
        return None
    where = f"{config.webapp_host}:{config.webapp_port}"
    try:
        await web.TCPSite(runner, config.webapp_host, config.webapp_port).start()
    except OSError as error:
        logger.warning("Mini App server cannot listen on %s: %s", where, error)
        await runner.cleanup()
        return None
    logger.info("Mini App server listens on %s", where)
    return runner
