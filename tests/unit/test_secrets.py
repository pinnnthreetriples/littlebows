"""Secrets stay out of logs, reprs and the shipped config template."""

import logging
import sys
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
from aiogram import Bot
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer
from aiogram.types import Chat, Document, File, Message, Update, User
from aiohttp import web
from sqlalchemy import update
from sqlalchemy.ext.asyncio import create_async_engine

from shop_bot import main
from shop_bot.config import Settings
from shop_bot.db.base import Base
from shop_bot.db.models.content import Screen
from shop_bot.db.session import make_sessionmaker
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.main import build_dispatcher
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.redact import RedactTokens
from shop_bot.repos.uow import Uow
from shop_bot.services import jobs
from shop_bot.services.backup import build_archive
from shop_bot.services.seed import seed
from tests.handlers.harness import ADMIN_ID, Chatter, RecordingSession

TOKEN = "123456789:" + "LEAKsecret" * 3 + "fake0"  # fake, shaped like a real bot token
SECRET = TOKEN.split(":", 1)[1]
EXAMPLE = Path(__file__).resolve().parents[2] / ".env.example"


@pytest.fixture
async def file_server() -> AsyncIterator[str]:
    """Loopback stand-in for Telegram's file server: every download answers 502."""

    async def bad_gateway(_request: web.Request) -> web.Response:
        return web.Response(status=502, text="Bad Gateway")

    app = web.Application()
    app.router.add_route("*", "/{tail:.*}", bad_gateway)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    host, port = runner.addresses[0][:2]
    yield f"http://{host}:{port}"
    await runner.cleanup()


class FailingDownloads(RecordingSession):
    """The harness session, but downloads go through aiogram's real aiohttp session, so the
    error is aiohttp's own, with the token in its URL."""

    def __init__(self, base: str) -> None:
        super().__init__()
        self.api = TelegramAPIServer.from_base(base)
        self.real = AiohttpSession(api=self.api)

    async def make_request(self, bot_: Bot, method: Any, timeout: int | None = None) -> Any:
        if type(method).__name__ == "GetFile":
            self.calls.append(method)
            return File(file_id=method.file_id, file_unique_id="u", file_path="docs/f.txt")
        return await super().make_request(bot_, method, timeout)

    async def stream_content(self, *args: Any, **kwargs: Any):  # type: ignore[override]
        async for chunk in self.real.stream_content(*args, **kwargs):
            yield chunk

    async def close(self) -> None:
        await self.real.close()


@pytest.fixture
async def leak_bot(file_server: str) -> AsyncIterator[Bot]:
    bot = Bot(TOKEN, session=FailingDownloads(file_server))
    yield bot
    await bot.session.close()


async def test_backup_skips_a_failed_image_without_logging_the_token(
    tmp_path: Path, leak_bot: Bot, caplog: pytest.LogCaptureFixture
) -> None:
    url = f"sqlite+aiosqlite:///{(tmp_path / 'bot.db').as_posix()}"
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session, demo=True)
        await session.execute(update(Screen).where(Screen.key == "main").values(photo_file_id="F"))
        await session.commit()
    caplog.set_level(logging.WARNING)
    async with maker() as session:
        _, saved, total = await build_archive(leak_bot, Uow(session), url)
    await engine.dispose()
    assert (saved, total) == (0, 1)
    assert "skipped file F: ClientResponseError" in caplog.text
    assert SECRET not in caplog.text


async def test_no_backup_is_sent_by_itself(tmp_path: Path, leak_bot: Bot) -> None:
    url = f"sqlite+aiosqlite:///{(tmp_path / 'bot.db').as_posix()}"
    engine = create_async_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    config = Settings(bot_token=TOKEN, admin_ids=frozenset({ADMIN_ID}), database_url=url)
    await jobs.tick(leak_bot, maker, config)
    await engine.dispose()
    assert isinstance(leak_bot.session, FailingDownloads)
    assert not [c for c in leak_bot.session.calls if type(c).__name__ == "SendDocument"]


def _document(update_id: int) -> Update:
    message = Message(
        message_id=7,
        date=datetime.now(),
        chat=Chat(id=ADMIN_ID, type="private"),
        from_user=User(id=ADMIN_ID, is_bot=False, first_name="Admin"),
        document=Document(file_id="D", file_unique_id="D", file_name="keys.txt", file_size=10),
    )
    return Update(update_id=update_id, message=message)


async def test_failed_stock_file_download_is_explained_not_logged(
    leak_bot: Bot, sessionmaker, caplog: pytest.LogCaptureFixture
) -> None:
    dp = build_dispatcher(Settings(bot_token=TOKEN, admin_ids=frozenset({ADMIN_ID})), sessionmaker)
    assert isinstance(leak_bot.session, FailingDownloads)
    admin = Chatter(dp, leak_bot, leak_bot.session, ADMIN_ID)
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="products", action="ask", item_id=1, value="stock").pack())
    caplog.set_level(logging.INFO)
    await dp._process_update(leak_bot, _document(99))  # the entry point polling uses
    replies = [c.text or "" for c in leak_bot.session.calls if type(c).__name__ == "SendMessage"]
    assert "Telegram не отдал файл" in replies[-1]
    assert SECRET not in caplog.text


def test_log_filter_masks_tokens_in_message_args_and_traceback() -> None:
    try:
        raise RuntimeError(f"url='https://api.telegram.org/file/bot{TOKEN}/x'")
    except RuntimeError:
        record = logging.LogRecord(
            "t",
            logging.ERROR,
            __file__,
            1,
            "failed %s and %s",
            (TOKEN, "987654321:" + "A" * 35),
            exc_info=sys.exc_info(),
        )
    assert RedactTokens().filter(record)
    text = logging.Formatter().format(record)
    assert SECRET not in text and "A" * 35 not in text
    assert text.count("<token hidden>") == 3


def test_api_keys_stay_out_of_reprs() -> None:
    assert "cb-key" not in repr(CryptoBot("https://cb", "cb-key"))


def test_empty_secrets_mean_switched_off() -> None:
    config = Settings(
        bot_token="1:x",  # noqa: S106
        cryptobot_token="",
        stars_bot_token="",
    )
    assert (config.cryptobot_token, config.stars_bot_token) == (None, None)


def _example() -> Settings:
    return Settings(_env_file=EXAMPLE, bot_token="1:placeholder")  # type: ignore[call-arg]  # noqa: S106


def test_env_example_has_no_admin_and_no_demo_goods() -> None:
    assert _example().admin_ids == frozenset()
    assert _example().seed_demo is False


async def test_bot_refuses_to_start_without_admins(monkeypatch) -> None:
    async def no_migration(_url: str) -> None:
        raise AssertionError("must stop before touching any database")

    monkeypatch.setattr(main, "setup_logging", lambda: None)
    monkeypatch.setattr(main, "upgrade", no_migration)
    monkeypatch.setattr(main, "Settings", lambda: Settings(bot_token="1:x"))  # noqa: S106
    with pytest.raises(SystemExit, match="ADMIN_IDS"):
        await main.run()


def test_setup_logging_masks_on_every_handler(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    root = logging.getLogger()
    saved = root.handlers[:], root.level
    noisy = [logging.getLogger(name) for name in ("httpx", "aiogram.event")]
    try:
        main.setup_logging()
        assert root.handlers and all(
            any(isinstance(f, RedactTokens) for f in h.filters) for h in root.handlers
        )
        assert logging.getLogger("httpx").level == logging.WARNING
    finally:
        for handler in root.handlers:
            handler.close()
        root.handlers[:], level = saved
        root.setLevel(level)
        for logger in noisy:
            logger.setLevel(logging.NOTSET)


def test_retired_orbchain_env_vars_do_not_break_startup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ORBCHAIN_API_KEY", "left-over")
    monkeypatch.setenv("ORBCHAIN_API_BASE", "https://old.example")
    token = Settings(bot_token="1:x").bot_token  # noqa: S106 - fake test token
    assert token.get_secret_value() == "1:x"
