"""GET /healthz for the outside uptime check (.github/workflows/uptime.yml): the bot's process answers,
its database reads, its Telegram polling runs and so does the Stars bot's. It tells no more than that (ok or not, which part),
asks Telegram nothing and is never cached."""

from dataclasses import dataclass

from aiogram import Dispatcher
from aiohttp import web
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.webapp.keys import MAKER, STARS

PATH = "/healthz"


@dataclass
class Polling:
    """Set by the shop dispatcher's startup and shutdown (start_polling emits both)."""

    on: bool = False


POLLING = web.AppKey("polling", Polling)


def watch(dp: Dispatcher, state: Polling) -> None:
    async def started() -> None:
        state.on = True

    async def stopped() -> None:
        state.on = False

    dp.startup.register(started)
    dp.shutdown.register(stopped)


async def health(request: web.Request) -> web.Response:
    try:
        async with request.app[MAKER]() as session:
            await session.execute(text("SELECT 1"))
        db = True
    except (SQLAlchemyError, OSError):
        db = False
    bot = request.app[POLLING].on
    stars = request.app[STARS].listening
    ok = db and bot and stars
    # never cached: static_files.add_headers marks it no-store
    parts = {"ok": ok, "db": db, "bot": bot, "stars": stars}
    return web.json_response(parts, status=200 if ok else 503)


def add_routes(app: web.Application, dp: Dispatcher | None) -> None:
    app[POLLING] = Polling()
    if dp is not None:
        watch(dp, app[POLLING])
    app.router.add_get(PATH, health)
