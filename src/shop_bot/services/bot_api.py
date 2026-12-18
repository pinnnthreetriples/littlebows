"""Which Telegram Bot API server the main bot talks to.

By default the public one (api.telegram.org): files up to 20 MB. With `BOT_API_URL` in `.env`
(deploy/bot-api/: the official telegram-bot-api program on this machine, in `--local` mode) the main
bot downloads files up to 2 GB; getFile then answers with a path on our own disk.

A bot token is logged in on one server at a time. Moving the token from the public server to ours
needs `logOut` on the public one (the move to ours is immediate; the way back is closed for 10
minutes). `choose` does it by itself, once, and remembers where the token is (the setting
`bot_api_mode`: «cloud» or the local address), so the whole switch is one line in `.env` and a
restart. It never moves the bot to a server that does not answer. The Stars bot stays public."""

import logging
from pathlib import Path

import aiohttp
from aiogram import Bot
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow

logger = logging.getLogger(__name__)

MODE = "bot_api_mode"
CLOUD = "cloud"
HEALTH_TIMEOUT = 5


def local_session(url: str) -> AiohttpSession:
    return AiohttpSession(api=TelegramAPIServer.from_base(url, is_local=True))


async def healthy(url: str) -> bool:
    """The server answers HTTP at all. It is asked nothing about a token: the first request with
    a token would log the bot in there before the public server let it go."""
    try:
        timeout = aiohttp.ClientTimeout(total=HEALTH_TIMEOUT)
        async with aiohttp.ClientSession(timeout=timeout) as http, http.get(url + "/") as answer:
            return answer.status < 500
    except (aiohttp.ClientError, TimeoutError):
        return False


async def _log_out(token: str, session: AiohttpSession | None) -> bool:
    bot = Bot(token, session=session)
    try:
        return await bot.log_out()
    except (TelegramAPIError, aiohttp.ClientError, TimeoutError) as error:
        logger.error("logOut failed: %s", error)
        return False
    finally:
        await bot.session.close()


async def _recorded(sessionmaker: async_sessionmaker) -> str:
    """The local address the token is logged in on; '' when it is on the public server."""
    async with sessionmaker() as session:
        value = await Uow(session).settings.get(MODE)
    return "" if value in ("", CLOUD) else value


async def _remember(sessionmaker: async_sessionmaker, url: str) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(MODE, url or CLOUD)
        await uow.commit()


async def choose(config: Settings, sessionmaker: async_sessionmaker) -> AiohttpSession | None:
    """The session of the main bot: None means the public Bot API."""
    token = config.bot_token.get_secret_value()
    wanted, recorded = config.bot_api_url, await _recorded(sessionmaker)
    if wanted == recorded:
        return local_session(wanted) if wanted else None
    if (
        not wanted
    ):  # the way back: the token leaves the local server (the public one wakes in 10 min)
        if await _log_out(token, local_session(recorded)):
            await _remember(sessionmaker, "")
            logger.warning("The bot is back on the public Bot API (it may wait up to 10 minutes)")
            return None
        logger.error("logOut on %s failed: the bot stays on the public API for now", recorded)
        return None
    if not await healthy(wanted):
        logger.error(
            "%s does not answer: the bot stays on %s", wanted, recorded or "the public API"
        )
        return local_session(recorded) if recorded else None
    if recorded:  # from one local address to another: not supported, stay where the token is
        logger.error("The bot is on %s; return it to the public API first", recorded)
        return local_session(recorded)
    await _remember(sessionmaker, wanted)  # before logOut: a crash in between keeps the truth
    if await _log_out(token, None):
        logger.warning("The bot moved to the local Bot API %s", wanted)
        return local_session(wanted)
    await _remember(sessionmaker, "")
    logger.error("logOut on the public API failed: the bot stays there")
    return None


async def download(bot: Bot, file_id: str, destination: Path, timeout: int = 120) -> None:
    """A Telegram file into `destination` with either server; with ours its copy is removed."""
    info = await bot.get_file(file_id)
    if not info.file_path:
        raise ValueError("getFile gave no path")
    await bot.download_file(info.file_path, destination=destination, timeout=timeout)
    if bot.session.api.is_local:
        forget(info.file_path)


def forget(file_path: str) -> None:
    """Removes the copy the local server keeps of a downloaded file (a missing one is fine)."""
    try:
        Path(file_path).unlink(missing_ok=True)
    except OSError as error:
        # On the server the bot's unit keeps /opt read-only: the cleaning timer of
        # deploy/bot-api removes the copy within minutes, so this is no news.
        logger.debug("The Bot API's copy %s is left to the cleaning timer: %s", file_path, error)
