import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from logging.handlers import RotatingFileHandler
from pathlib import Path

import sentry_sdk
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.storage.base import BaseStorage
from aiogram.utils.backoff import Backoff, BackoffConfig
from aiogram.utils.token import TokenValidationError, extract_bot_id

from shop_bot import analytics, sentry
from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.migrate import upgrade
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.handlers import build_router
from shop_bot.handlers.admin import broadcast_send
from shop_bot.handlers.stars import build_stars_router
from shop_bot.middlewares.context import ContextMiddleware
from shop_bot.middlewares.pings import PingCleanup
from shop_bot.redact import RedactTokens, mask
from shop_bot.repos.uow import Uow
from shop_bot.services import admins, bot_api, day_visits
from shop_bot.services.commands import refresh_menus
from shop_bot.services.jobs import run_forever
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices.ticker import run_ticker
from shop_bot.services.notify import to_admins
from shop_bot.services.peek_queue import run_peeks
from shop_bot.services.seed import seed
from shop_bot.services.stars_bot import PREVIOUS, StarsBot, listen, resume_previous
from shop_bot.services.stars_bot import SETTING as STARS_TOKEN_SETTING
from shop_bot.services.video_dispatch import forever as dispatch_videos
from shop_bot.services.widgets.intake import AnswerMiddleware
from shop_bot.webapp.server import start_webapp

LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"
NO_ADMINS = "ADMIN_IDS в .env пуст: укажите свой Telegram ID (несколько — через запятую)."
# Seconds between the tries of a Stars bot Telegram does not answer at its start.
STARS_RETRY = BackoffConfig(min_delay=2, max_delay=60, factor=2, jitter=0.1)
STARS_ALERT_AFTER = 6  # tries (about a minute) before the admins are told
logger = logging.getLogger(__name__)


def build_dispatcher(
    config: Settings,
    sessionmaker,
    stars: StarsBot | None = None,
    storage: BaseStorage | None = None,
) -> Dispatcher:
    dp = Dispatcher(storage=storage, config=config, stars=stars or StarsBot())
    if sentry_sdk.is_initialized():
        dp.update.outer_middleware(sentry.SentryScope(config))
    SLOTS.bind(dp.storage, extract_bot_id(config.bot_token.get_secret_value()))
    middleware = ContextMiddleware(sessionmaker, config, reachable=True)
    dp.message.outer_middleware(middleware)
    dp.my_chat_member.outer_middleware(middleware)
    # AnswerMiddleware first: it wraps ContextMiddleware and answers every widget query once.
    dp.widget_query.outer_middleware(AnswerMiddleware())
    dp.widget_query.outer_middleware(middleware)
    dp.callback_query.outer_middleware(middleware)
    dp.channel_post.outer_middleware(middleware)
    dp.edited_channel_post.outer_middleware(middleware)
    # Inside ContextMiddleware (registered after it): it uses its uow.
    dp.message.outer_middleware(PingCleanup())
    dp.callback_query.outer_middleware(PingCleanup())
    dp.include_router(build_router())
    return dp


def build_stars_dispatcher(
    config: Settings, sessionmaker, shop_bot: Bot, stars: StarsBot | None = None
) -> Dispatcher:
    """Its own dispatcher, so stars-bot updates never reach the shop screens."""
    dp = Dispatcher(config=config, shop_bot=shop_bot, stars=stars)
    if sentry_sdk.is_initialized():
        dp.update.outer_middleware(sentry.SentryScope(config))
    middleware = ContextMiddleware(sessionmaker, config)
    dp.message.outer_middleware(middleware)
    dp.pre_checkout_query.outer_middleware(middleware)
    dp.include_router(build_stars_router())
    return dp


async def reach_stars(bot: Bot, tell: Callable[[str], Awaitable[object]]) -> None:
    """Returns once Telegram has answered for the Stars bot. aiogram asks getMe before its polling
    and only once: a single failure there ended the polling until the next restart of the shop."""
    backoff = Backoff(STARS_RETRY)
    while True:
        try:
            await bot.me()  # remembered by the bot: the polling does not ask again
        except TelegramAPIError as error:
            logger.warning("The Stars bot is not listening yet, trying again: %s", error)
            await backoff.asleep()
            if backoff.counter == STARS_ALERT_AFTER:
                await tell(
                    "⚠️ Бот для оплаты звёздами не запустился: оплатить звёздами сейчас нельзя. "
                    f"Бот пробует снова сам. Ответ Telegram: {mask(str(error))}"
                )
        else:
            break
    if backoff.counter >= STARS_ALERT_AFTER:
        await tell("✅ Бот для оплаты звёздами снова принимает оплату.")


async def poll_stars(dp: Dispatcher, bot: Bot) -> None:
    # Signals stay with the shop dispatcher; this polling is cancelled when the shop one stops.
    try:
        await listen(dp, bot)
    except TelegramAPIError as error:
        logger.exception("Stars bot stopped, the shop keeps working without Stars: %s", error)


def build_stars(config: Settings, sessionmaker, stars_sessionmaker, shop_bot: Bot) -> StarsBot:
    """The holder of the Stars bot; each bot it gets listens through a dispatcher of its own, on
    the connections of `stars_sessionmaker`."""

    async def tell(text: str) -> None:
        async with sessionmaker() as session:
            await to_admins(Uow(session), shop_bot, config, text)

    async def poll(bot: Bot) -> None:
        stars.silent.add(bot.id)
        try:
            await reach_stars(bot, tell)
            stars.silent.discard(bot.id)
            dp = build_stars_dispatcher(config, stars_sessionmaker, shop_bot, stars)
            await poll_stars(dp, bot)
        finally:
            stars.silent.discard(bot.id)
            await bot.session.close()  # the polling closes it, a stop before the polling did not

    stars = StarsBot(poll)
    return stars


async def stars_token(config: Settings, sessionmaker) -> str:
    """The token chosen in the admin panel, else the one of the .env file ('' when neither)."""
    async with sessionmaker() as session:
        saved = await Uow(session).settings.get(STARS_TOKEN_SETTING)
    if saved:
        return saved
    return config.stars_bot_token.get_secret_value() if config.stars_bot_token else ""


def setup_logging() -> None:
    Path("data").mkdir(exist_ok=True)
    handlers: list[logging.Handler] = [
        logging.StreamHandler(),
        RotatingFileHandler("data/bot.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8"),
    ]
    for handler in handlers:
        handler.addFilter(RedactTokens())
    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT, handlers=handlers, force=True)
    # Request lines and per-update timings are noise; their warnings and errors still show.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("aiogram.event").setLevel(logging.WARNING)


class Clock:
    """One INFO line per phase of the start: the deploy's log shows where the time goes."""

    def __init__(self) -> None:
        self.start = self.last = time.perf_counter()

    def lap(self, phase: str) -> None:
        now = time.perf_counter()
        logger.info("Startup: %s in %.1f s", phase, now - self.last)
        self.last = now


async def open_database(config: Settings, clock: Clock):
    if config.database_url.startswith("sqlite"):
        Path("data").mkdir(exist_ok=True)
    await upgrade(config.database_url)
    clock.lap("migrations")
    engine = make_engine(config.database_url)
    sessionmaker = make_sessionmaker(engine)
    async with sessionmaker() as session:
        await seed(session)
        await admins.own(Uow(session), config)  # remembered: analytics.py asks who the admins are
    clock.lap("seed")
    return engine, sessionmaker


async def attach_stars(config: Settings, sessionmaker, stars: StarsBot) -> None:
    token = await stars_token(config, sessionmaker)
    if token:
        try:
            await stars.attach(Bot(token, default=DefaultBotProperties()))
        except TokenValidationError as error:
            logger.error(
                "The Stars bot token is malformed, the shop starts without Stars: %s", error
            )
    async with sessionmaker() as session:
        resume_previous(stars, await Uow(session).settings.get(PREVIOUS))


async def make_bot(config: Settings, sessionmaker) -> Bot:
    session = await bot_api.choose(config, sessionmaker)
    return Bot(config.bot_token.get_secret_value(), session=session, default=DefaultBotProperties())


async def run() -> None:
    setup_logging()
    config = Settings()  # type: ignore[call-arg]
    if not config.admin_ids:
        raise SystemExit(NO_ADMINS)
    if sentry.setup(config):
        logger.info("Error reports: on (Sentry, release %s)", sentry.release() or "unknown")
    if analytics.setup(config):
        logger.info("Analytics: on (PostHog, %s)", config.posthog_host)
    clock = Clock()
    engine, sessionmaker = await open_database(config, clock)
    bot = await make_bot(config, sessionmaker)
    # Telegram waits 10 s for a payment check: a crowd holding the shop's connections must not delay it.
    stars_engine = make_engine(config.database_url)
    stars = build_stars(config, sessionmaker, make_sessionmaker(stars_engine), bot)
    dp = build_dispatcher(config, sessionmaker, stars, DbStorage())
    await attach_stars(config, sessionmaker, stars)
    clock.lap("dispatcher and Stars bot")
    # The site first: the command menus (a dozen calls to Telegram) are sent beside the bot.
    webapp = await start_webapp(config, sessionmaker, bot, stars, dp)
    clock.lap("web server")
    menus = asyncio.create_task(refresh_menus(bot, config, sessionmaker))
    jobs = asyncio.create_task(run_forever(bot, sessionmaker, config))
    stop_delivery = asyncio.Event()
    deliveries = asyncio.create_task(dispatch_videos(bot, sessionmaker, config, stop_delivery))
    timers = asyncio.create_task(run_ticker(bot, sessionmaker))
    peeks = asyncio.create_task(run_peeks(bot, sessionmaker, config))
    await broadcast_send.resume(bot, sessionmaker, config)
    logger.info("Startup: polling after %.1f s", time.perf_counter() - clock.start)
    try:
        await dp.start_polling(bot, tasks_concurrency_limit=64, close_bot_session=False)
    finally:
        await broadcast_send.stop()
        if webapp is not None:
            await webapp.cleanup()
        for task in (menus, jobs, timers, peeks):
            task.cancel()
        stop_delivery.set()
        await _stop_tasks(deliveries, [menus, jobs, timers, peeks])
        try:
            await stars.close()
            await bot.session.close()  # not before: the last payments are answered through it
            await day_visits.drain()
            await stars_engine.dispose()
            await engine.dispose()
        finally:
            # whatever failed above, the queued reports (often of why it stops) and events still go out
            await asyncio.gather(
                asyncio.to_thread(sentry.flush), asyncio.to_thread(analytics.shutdown)
            )


async def _stop_tasks(deliveries, tasks: list[asyncio.Task]) -> None:
    try:
        await asyncio.wait_for(deliveries, timeout=35)
    except TimeoutError as error:
        logger.warning(
            "Delivery shutdown timed out; in-flight sends retained for reconciliation: %s", error
        )
    await asyncio.gather(*tasks, return_exceptions=True)


def main() -> None:
    asyncio.run(run())


if __name__ == "__main__":
    main()
