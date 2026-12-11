import asyncio
import logging
from collections.abc import Coroutine
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.storage.base import BaseStorage
from aiogram.utils.token import TokenValidationError, extract_bot_id

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.migrate import upgrade
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.discord_ui.messenger import install as install_discord_messenger
from shop_bot.discord_ui.photos import Photos
from shop_bot.discord_ui.runner import start_discord
from shop_bot.handlers import build_router
from shop_bot.handlers.stars import build_stars_router
from shop_bot.middlewares.context import ContextMiddleware
from shop_bot.middlewares.pings import PingCleanup
from shop_bot.redact import RedactTokens
from shop_bot.repos.uow import Uow
from shop_bot.services.commands import setup_commands
from shop_bot.services.jobs import run_forever
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices.ticker import run_ticker
from shop_bot.services.seed import seed
from shop_bot.services.stars_bot import PREVIOUS, StarsBot, resume_previous
from shop_bot.services.stars_bot import SETTING as STARS_TOKEN_SETTING
from shop_bot.services.video_dispatch import forever as dispatch_videos
from shop_bot.services.widgets.intake import AnswerMiddleware
from shop_bot.webapp.server import start_webapp

LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"
NO_ADMINS = "ADMIN_IDS в .env пуст: укажите свой Telegram ID (несколько — через запятую)."
logger = logging.getLogger(__name__)


def build_dispatcher(
    config: Settings,
    sessionmaker,
    stars: StarsBot | None = None,
    storage: BaseStorage | None = None,
) -> Dispatcher:
    dp = Dispatcher(storage=storage, config=config, stars=stars or StarsBot())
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
    middleware = ContextMiddleware(sessionmaker, config)
    dp.message.outer_middleware(middleware)
    dp.pre_checkout_query.outer_middleware(middleware)
    dp.include_router(build_stars_router())
    return dp


async def poll_stars(dp: Dispatcher, bot: Bot) -> None:
    # Signals stay with the shop dispatcher; this polling is cancelled when the shop one stops.
    try:
        await dp.start_polling(bot, handle_signals=False)
    except TelegramAPIError as error:
        logger.exception("Stars bot stopped, the shop keeps working without Stars: %s", error)


def build_stars(config: Settings, sessionmaker, shop_bot: Bot) -> StarsBot:
    """The holder of the Stars bot; each bot it gets listens through a dispatcher of its own."""

    def poll(bot: Bot) -> Coroutine[Any, Any, None]:
        return poll_stars(build_stars_dispatcher(config, sessionmaker, shop_bot, stars), bot)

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


async def run() -> None:
    setup_logging()
    config = Settings()  # type: ignore[call-arg]
    if not config.admin_ids:
        raise SystemExit(NO_ADMINS)
    if config.database_url.startswith("sqlite"):
        Path("data").mkdir(exist_ok=True)
    await upgrade(config.database_url)
    engine = make_engine(config.database_url)
    sessionmaker = make_sessionmaker(engine)
    async with sessionmaker() as session:
        await seed(session)
    bot = Bot(config.bot_token.get_secret_value(), default=DefaultBotProperties())
    stars = build_stars(config, sessionmaker, bot)
    storage = DbStorage()
    dp = build_dispatcher(config, sessionmaker, stars, storage)
    async with sessionmaker() as session:
        added = await Uow(session).admins.ids()
    await setup_commands(bot, config, added)
    jobs = asyncio.create_task(run_forever(bot, sessionmaker, config))
    stop_delivery = asyncio.Event()
    deliveries = asyncio.create_task(dispatch_videos(bot, sessionmaker, config, stop_delivery))
    timers = asyncio.create_task(run_ticker(bot, sessionmaker))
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
    webapp = await start_webapp(config, sessionmaker, bot, stars, dp)
    discord_bot = start_discord(config, sessionmaker, bot)
    if discord_bot is not None:
        install_discord_messenger(discord_bot.client, sessionmaker, Photos(bot))
    try:
        await dp.start_polling(bot, tasks_concurrency_limit=64, close_bot_session=False)
    finally:
        if discord_bot is not None:
            await discord_bot.stop()
        if webapp is not None:
            await webapp.cleanup()
        jobs.cancel()
        timers.cancel()
        stop_delivery.set()
        await _stop_tasks(deliveries, jobs, timers, bot)
        await stars.close()
        await engine.dispose()


async def _stop_tasks(deliveries, jobs, timers, bot: Bot) -> None:
    try:
        await asyncio.wait_for(deliveries, timeout=35)
    except TimeoutError as error:
        logger.warning(
            "Delivery shutdown timed out; in-flight sends retained for reconciliation: %s", error
        )
    await asyncio.gather(jobs, timers, return_exceptions=True)
    await bot.session.close()


def main() -> None:
    asyncio.run(run())


if __name__ == "__main__":
    main()
