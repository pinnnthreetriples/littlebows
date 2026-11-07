"""The Stars bot holder: replacing the bot while the shop runs, and what the old one still does."""

import asyncio
from datetime import timedelta
from typing import Any

import pytest
from aiogram import Bot

from shop_bot.services.errors import Notice
from shop_bot.services.stars_bot import StarsBot
from tests.handlers.harness import RecordingSession

SHOP = "1:shop"
FIRST, SECOND = "2:first", "3:second"  # noqa: S105 - fake test tokens


class ClosingSession(RecordingSession):
    closed = False

    async def close(self) -> None:
        self.closed = True


class Listener:
    """Stands in for the polling of a bot: runs until cancelled, like the real one."""

    def __init__(self) -> None:
        self.listening: set[int] = set()

    async def poll(self, bot: Bot) -> None:
        self.listening.add(bot.id)
        try:
            await asyncio.Event().wait()
        finally:
            self.listening.discard(bot.id)


def _bot(token: str) -> Bot:
    return Bot(token, session=ClosingSession())


async def test_a_replaced_bot_keeps_listening_for_its_open_invoices_then_stops() -> None:
    listener = Listener()
    stars = StarsBot(listener.poll)
    first, second = _bot(FIRST), _bot(SECOND)
    stars.attach(first)
    await asyncio.sleep(0)
    assert listener.listening == {first.id}
    stars.attach(second, keep_previous=timedelta(seconds=0.2))
    await asyncio.sleep(0.05)
    assert stars.bot is second and listener.listening == {first.id, second.id}
    await asyncio.sleep(0.4)
    assert listener.listening == {second.id}
    await stars.close()
    assert listener.listening == set()


async def test_closing_the_shop_stops_a_bot_that_is_still_in_its_grace_time() -> None:
    listener = Listener()
    stars = StarsBot(listener.poll)
    stars.attach(_bot(FIRST))
    stars.attach(_bot(SECOND), keep_previous=timedelta(hours=1))
    await asyncio.sleep(0.05)
    assert len(listener.listening) == 2
    await stars.close()
    assert listener.listening == set()


async def test_a_holder_without_a_listener_only_holds_the_bot() -> None:
    stars = StarsBot()
    bot = _bot(FIRST)
    stars.attach(bot)
    assert stars.bot is bot
    await stars.close()


@pytest.mark.parametrize("token", ["", "plain text", "12 34:abc", ":abc", "12:"])
async def test_a_malformed_token_is_a_notice(token: str) -> None:
    with pytest.raises(Notice, match="не похоже на токен"):
        await StarsBot(make=_bot).open(token, shop=_bot(SHOP))


async def test_a_refused_bot_is_closed_and_not_connected() -> None:
    made: list[Bot] = []

    def make(token: str) -> Bot:
        made.append(_bot(token))
        return made[-1]

    stars = StarsBot(make=make)
    with pytest.raises(Notice, match="основной бот"):
        await stars.open("1:other", shop=_bot(SHOP))
    assert stars.bot is None
    session: Any = made[0].session
    assert session.closed
