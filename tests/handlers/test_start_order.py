"""The start: the site listens before the command menus are sent, the menus go beside the bot and
only when they changed, and Telegram refusing them never stops the bot."""

import asyncio
import logging

import pytest
from aiogram import Bot, Dispatcher
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import SetMyCommands

from shop_bot import main
from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import commands
from tests.handlers.harness import RecordingSession


def _menus(bot: Bot) -> list[SetMyCommands]:
    assert isinstance(bot.session, RecordingSession)
    return [call for call in bot.session.calls if isinstance(call, SetMyCommands)]


async def test_the_menus_are_sent_once_and_again_only_when_they_change(
    bot: Bot, config: Settings, sessionmaker
) -> None:
    await commands.refresh_menus(bot, config, sessionmaker)
    sent = len(_menus(bot))
    assert sent == 2 * len(commands.LANGS)  # the default menus and the admin's, per language
    await commands.refresh_menus(bot, config, sessionmaker)
    assert len(_menus(bot)) == sent  # a restart with the same menus asks Telegram nothing
    more = config.model_copy(update={"admin_ids": frozenset({*config.admin_ids, 4242})})
    await commands.refresh_menus(bot, more, sessionmaker)
    assert len(_menus(bot)) == sent + 3 * len(commands.LANGS)  # a new admin: all of them again


class Unreachable(RecordingSession):
    async def make_request(self, bot, method, timeout=None):
        raise TelegramNetworkError(method=method, message="down")


async def test_telegram_refusing_the_menus_is_only_logged(
    config: Settings, sessionmaker, caplog: pytest.LogCaptureFixture
) -> None:
    bot = Bot(config.bot_token.get_secret_value(), session=Unreachable())
    with caplog.at_level(logging.ERROR):
        await commands.refresh_menus(bot, config, sessionmaker)  # no exception
    assert "command menus were not updated" in caplog.text
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(commands.SENT) == ""  # tried again next start


class _Engine:
    async def dispose(self) -> None:
        return None


async def test_the_site_listens_before_the_menus_are_sent(
    config: Settings, sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    order: list[str] = []
    never = asyncio.Event()

    async def database(_config, clock):
        return _Engine(), sessionmaker

    async def site(*_args):
        order.append("site")

    async def menus(*_args):
        order.append("menus")
        await never.wait()  # Telegram does not answer

    async def idle(*_args):
        await never.wait()

    async def polling(_dp, *_bots, **_kwargs):
        await asyncio.sleep(0.05)  # the bot answers for a while, then stops
        order.append("polling stopped")

    monkeypatch.setattr(main, "setup_logging", lambda: None)
    monkeypatch.setattr(main, "Settings", lambda: config)
    monkeypatch.setattr(main, "open_database", database)
    monkeypatch.setattr(main, "start_webapp", site)
    monkeypatch.setattr(main, "refresh_menus", menus)
    for name in ("run_forever", "run_ticker", "run_peeks"):
        monkeypatch.setattr(main, name, idle)
    monkeypatch.setattr(main, "dispatch_videos", lambda *_args: asyncio.sleep(0))
    monkeypatch.setattr(Dispatcher, "start_polling", polling)
    await asyncio.wait_for(main.run(), 10)  # the menus never came, yet the bot ran and stopped
    assert order == ["site", "menus", "polling stopped"]
