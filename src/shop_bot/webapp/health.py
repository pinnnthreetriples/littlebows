"""GET /healthz for the outside uptime check (.github/workflows/uptime.yml): the bot's process answers,
its database reads, its Telegram polling runs and so does the Stars bot's, its background job and its video dispatcher
take their turns (services/heartbeat.py). It tells no more than that (ok or not, which part), asks Telegram nothing and
is never cached. scripts/deploy.sh waits for these parts by name."""

import time
from dataclasses import dataclass, field

from aiogram import Dispatcher
from aiohttp import web
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.services import heartbeat
from shop_bot.webapp.keys import MAKER, STARS

PATH = "/healthz"


@dataclass
class Polling:
    """Set by the shop dispatcher's startup and shutdown (start_polling emits both)."""

    on: bool = False
    since: float = field(default_factory=time.monotonic)  # when the web server was built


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
    polling = request.app[POLLING]
    parts = {
        "db": db,
        "bot": polling.on,
        "stars": request.app[STARS].listening,
        "jobs": heartbeat.JOBS.alive(polling.since),
        "videos": heartbeat.VIDEOS.alive(polling.since),
    }
    ok = all(parts.values())
    # never cached: static_files.add_headers marks it no-store
    return web.json_response({"ok": ok, **parts}, status=200 if ok else 503)


def add_routes(app: web.Application, dp: Dispatcher | None) -> None:
    app[POLLING] = Polling()
    if dp is not None:
        watch(dp, app[POLLING])
    app.router.add_get(PATH, health)
