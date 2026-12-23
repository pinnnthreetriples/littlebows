"""The buyer is told about the goods once, even when the background job looks at the invoice while
the message is on its way."""

import asyncio
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import pytest
from aiogram import Bot
from aiogram.methods import SendMessage, TelegramMethod
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.user import pay
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.render import Rendered
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    PAYER,
    archive,
    invoice,
    recording_bot,
    row,
    sent,
)


class SlowFirst(RecordingSession):
    """Telegram thinks about the first message until `answer` is set; the others go at once."""

    def __init__(self) -> None:
        super().__init__()
        self.asked, self.answer = asyncio.Event(), asyncio.Event()

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None):
        if isinstance(method, SendMessage) and not self.asked.is_set():
            self.asked.set()
            await self.answer.wait()
        return await super().make_request(bot, method, timeout)


async def _job(maker: async_sessionmaker, bot: Bot) -> None:
    async with maker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)


async def test_the_job_does_not_repeat_a_message_on_its_way(filedb: async_sessionmaker) -> None:
    await archive(filedb)
    invoice_id = await invoice(filedb, status="paid")
    telegram = SlowFirst()
    bot = Bot(TEST_TOKEN, session=telegram)

    async def paid() -> None:
        async with filedb() as session:
            assert await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)

    payment = asyncio.create_task(paid())
    await telegram.asked.wait()
    await _job(filedb, bot)  # the 30-second job, in the middle of the send
    telegram.answer.set()
    await payment
    assert len(sent(bot, OWNER)) == 1
    assert (await row(filedb, invoice_id)).notified_at is not None


async def test_the_job_does_not_repeat_that_the_order_comes_later(
    filedb: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("_told", "_alerted"):
        monkeypatch.setattr(fulfil, name, set())  # invoice ids repeat between tests
    invoice_id = await invoice(filedb, status="paid", count=99)  # more than there are
    telegram = SlowFirst()
    bot = Bot(TEST_TOKEN, session=telegram)

    async def paid() -> None:
        async with filedb() as session:
            assert not await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)

    payment = asyncio.create_task(paid())
    await telegram.asked.wait()
    await _job(filedb, bot)
    telegram.answer.set()
    await payment
    await _job(filedb, bot)
    assert len(sent(bot, OWNER)) == 1


async def test_the_job_looks_again_at_an_invoice_it_found_earlier(
    filedb: async_sessionmaker,
) -> None:
    await archive(filedb)
    first = await invoice(filedb, status="paid", count=1)
    second = await invoice(filedb, PAYER, status="paid", count=1)
    async with filedb() as session:
        uow = Uow(session)
        await fulfil.deliver(uow, first)
        await fulfil.deliver(uow, second)
    telegram = SlowFirst()
    bot = Bot(TEST_TOKEN, session=telegram)
    job = asyncio.create_task(_job(filedb, bot))
    await telegram.asked.wait()  # the job is at the first one and has both on its list
    async with filedb() as session:
        await fulfil.announce(Uow(session), bot, second)
    telegram.answer.set()
    await job
    assert (len(sent(bot, OWNER)), len(sent(bot, PAYER))) == (1, 1)


async def test_the_job_sends_nothing_while_the_goods_are_being_shown(
    filedb: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(filedb)
    invoice_id = await invoice(filedb, OWNER, status="paid")
    job_bot = recording_bot()
    video = pay.KINDS["video"]

    async def slow_screen(uow: Uow, bot: Bot, found: Any, edit_mode: bool) -> Rendered:
        if bot is not job_bot:
            await _job(filedb, job_bot)  # the job comes while the screen is being built
        return await video.screen(uow, bot, found, edit_mode)

    monkeypatch.setitem(pay.KINDS, "video", replace(video, screen=slow_screen))
    async with filedb() as session:
        ctx: Any = SimpleNamespace(
            uow=Uow(session),
            bot=recording_bot(),
            user_id=OWNER,
            arg=invoice_id,
            edit_mode=False,
            config=CONFIG,
        )
        assert (await pay.check_view(ctx)).text
    assert sent(job_bot, OWNER) == []
    assert (await row(filedb, invoice_id)).notified_at is not None


async def test_a_failed_message_lets_the_next_try_through(
    filedb: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The mark «on its way» goes with the send, however it ends."""
    await archive(filedb)
    await invoice(filedb, status="paid")
    bot = recording_bot()

    async def cancelled(*_args: object) -> None:
        raise asyncio.CancelledError

    with monkeypatch.context() as patch:
        patch.setattr(fulfil, "send_screen", cancelled)
        with pytest.raises(asyncio.CancelledError):
            await _job(filedb, bot)
    await _job(filedb, bot)
    assert len(sent(bot, OWNER)) == 1
