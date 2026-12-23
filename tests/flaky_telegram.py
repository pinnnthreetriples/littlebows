"""Telegram that fails some calls: a lost connection, its server's error, a «wait», a refusal."""

from collections.abc import Callable
from typing import Any

from aiogram import Bot
from aiogram.exceptions import (
    TelegramAPIError,
    TelegramNetworkError,
    TelegramRetryAfter,
    TelegramServerError,
)
from aiogram.methods import TelegramMethod

from tests.handlers.harness import TEST_TOKEN, RecordingSession

Failure = Callable[[TelegramMethod[Any]], TelegramAPIError]


def lost(method: TelegramMethod[Any]) -> TelegramAPIError:
    return TelegramNetworkError(method, "connection lost")


def server(method: TelegramMethod[Any]) -> TelegramAPIError:
    return TelegramServerError(method, "Internal Server Error")


def wait(method: TelegramMethod[Any]) -> TelegramAPIError:
    return TelegramRetryAfter(method, "flood", retry_after=0)


class FlakyTelegram(RecordingSession):
    """The calls whose method's name starts with `prefix` fail with `failure` while it is set, or
    the first `times` of them. `failed`: the chats of those calls, in order."""

    def __init__(self) -> None:
        super().__init__()
        self.failure: Failure | None = None
        self.prefix, self.times = "", 10_000
        self.failed: list[int] = []

    def fail(self, prefix: str, failure: Failure, times: int = 10_000) -> None:
        self.prefix, self.failure, self.times = prefix, failure, times

    async def make_request(
        self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None
    ) -> Any:
        if self.failure and self.times and type(method).__name__.startswith(self.prefix):
            self.times -= 1
            self.failed.append(int(getattr(method, "chat_id", 0)))
            raise self.failure(method)
        return await super().make_request(bot, method, timeout)


def flaky() -> tuple[Bot, FlakyTelegram]:
    telegram = FlakyTelegram()
    return Bot(TEST_TOKEN, session=telegram), telegram
