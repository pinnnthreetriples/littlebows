import asyncio
import logging
from contextlib import suppress
from logging.handlers import RotatingFileHandler
from pathlib import Path

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramAPIError
from aiogram.fsm.storage.base import BaseStorage

from shop_bot.config import Settings
from shop_bot.db.fsm_storage import DbStorage
from shop_bot.db.migrate import upgrade
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.handlers import build_router
from shop_bot.handlers.stars import build_stars_router
from shop_bot.handlers.user.copier_live import UPDATER
from shop_bot.middlewares.context import ContextMiddleware
from shop_bot.redact import RedactTokens
from shop_bot.services.commands import setup_commands
from shop_bot.services.copier import start_copier, stop_copier
from shop_bot.services.jobs import run_forever
from shop_bot.services.live_screen import SLOTS
from shop_bot.services.notices.ticker import run_ticker
from shop_bot.services.seed import seed
from shop_bot.webapp.server import start_webapp

LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"
NO_ADMINS = "ADMIN_IDS в .env пуст: укажите свой Telegram ID (несколько — через запятую)."
logger = logging.getLogger(__name__)


def build_dispatcher(
    config: Settings, sessionmaker, stars_bot: Bot | None = None, storage: BaseStorage | None = None
) -> Dispatcher:
    dp = Dispatcher(storage=storage, config=config, stars_bot=stars_bot)
    middleware = ContextMiddleware(sessionmaker, config)
    dp.message.outer_middleware(middleware)
    dp.callback_query.outer_middleware(middleware)
    dp.include_router(build_router())
    return dp


def build_stars_dispatcher(config: Settings, sessionmaker, shop_bot: Bot) -> Dispatcher:
    """Its own dispatcher, so stars-bot updates never reach the shop screens."""
    dp = Dispatcher(config=config, shop_bot=shop_bot)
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
        await seed(session, demo=config.seed_demo)
    bot = Bot(config.bot_token.get_secret_value(), default=DefaultBotProperties())
    stars_bot = None
    if config.stars_bot_token is not None:
        stars_bot = Bot(config.stars_bot_token.get_secret_value(), default=DefaultBotProperties())
    storage = DbStorage()
    SLOTS.bind(storage, bot.id)
    dp = build_dispatcher(config, sessionmaker, stars_bot, storage)
    await setup_commands(bot, config)
    jobs = asyncio.create_task(run_forever(bot, sessionmaker, config))
    timers = asyncio.create_task(run_ticker(bot, sessionmaker))
    await start_copier(config, sessionmaker, bot)
    stars = None
    if stars_bot is not None:
        stars_dp = build_stars_dispatcher(config, sessionmaker, bot)
        stars = asyncio.create_task(poll_stars(stars_dp, stars_bot))
    webapp = await start_webapp(config, sessionmaker, bot, stars_bot)
    try:
        await dp.start_polling(bot)
    finally:
        if webapp is not None:
            await webapp.cleanup()
        jobs.cancel()
        timers.cancel()
        await UPDATER.stop()
        await stop_copier()
        if stars is not None:
            stars.cancel()
            with suppress(asyncio.CancelledError):
                await stars
        await engine.dispose()


def main() -> None:
    asyncio.run(run())


if __name__ == "__main__":
    main()
