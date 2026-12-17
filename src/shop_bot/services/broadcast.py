import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import InlineKeyboardMarkup

from shop_bot.services.actions import valid_url
from shop_bot.services.i18n import BASE, chain
from shop_bot.services.identity import is_discord
from shop_bot.services.live_screen import take_over
from shop_bot.services.messenger import MessengerError, RetryLater, Unreachable, send_screen
from shop_bot.services.render import BtnSpec, Rendered, Rows

logger = logging.getLogger(__name__)
SEND_DELAY = 0.05
MAX_WAIT = 30.0


@dataclass
class Report:
    delivered: int = 0
    blocked: list[int] = field(default_factory=list)
    failed: int = 0

    def text(self) -> str:
        return report_text(self.delivered, len(self.blocked), self.failed)


def report_text(delivered: int, blocked: int, failed: int) -> str:
    return (
        f"Рассылка завершена. Доставлено: {delivered}, "
        f"заблокировали бота: {blocked}, ошибок: {failed}."
    )


def parse_link_buttons(text: str) -> Rows:
    rows: Rows = []
    for line in text.splitlines():
        label, _, url = (part.strip() for part in line.partition("|"))
        if not label or not valid_url(url):
            raise ValueError(line)
        rows.append([BtnSpec(text=label[:64], url=url)])
    return rows


async def flood_safe[T](call: Callable[[], Awaitable[T]]) -> T:
    """`call()`, once more after the pause when Telegram asks to slow down."""
    try:
        return await call()
    except TelegramRetryAfter as error:
        await asyncio.sleep(error.retry_after)
        return await call()


async def _copy(
    bot: Bot, user_id: int, chat_id: int, message_id: int, markup: InlineKeyboardMarkup | None
) -> None:
    sent = await flood_safe(
        lambda: bot.copy_message(user_id, chat_id, message_id, reply_markup=markup)
    )
    # The post takes the place of the client's screen; the author's chat keeps its broadcast panel.
    if user_id != chat_id:
        await take_over(bot, user_id, sent.message_id)


def message_for[T](lang: str | None, base: T, variants: dict[str, T]) -> T:
    """The admin's message in the user's language, else in English, else the main one."""
    for code in chain(lang or BASE):
        if code in variants:
            return variants[code]
    return base


async def send_all(
    bot: Bot,
    targets: list[tuple[int, int]],
    chat_id: int,
    markup: InlineKeyboardMarkup | Callable[[int], InlineKeyboardMarkup | None] | None,
) -> Report:
    """`targets` are (user id, id of the admin's message that user gets). `markup` is the one
    keyboard for everyone, or a function from a user id to that person's keyboard."""
    report = Report()
    for user_id, message_id in targets:
        try:
            reply = (
                markup
                if markup is None or isinstance(markup, InlineKeyboardMarkup)
                else markup(user_id)
            )
            await _copy(bot, user_id, chat_id, message_id, reply)
            report.delivered += 1
        except TelegramForbiddenError:
            report.blocked.append(user_id)
        except Exception as error:
            logger.exception("Broadcast to %s failed: %s", user_id, error)
            report.failed += 1
        await asyncio.sleep(SEND_DELAY)
    return report


async def send_screens(bot: Bot, items: list[tuple[int, Rendered]]) -> Report:
    """A message of its own for each person of either messenger, paced like `send_all`. Whoever
    cannot be messaged (blocked the bot, DMs closed) is counted as blocked."""
    report = Report()
    for user_id, screen in items:
        await send_one(bot, user_id, screen, report)
    return report


async def send_one(bot: Bot, user_id: int, screen: Rendered, report: Report) -> bool:
    """One person; what happened goes into `report`, nothing is raised. True when it arrived."""
    try:
        try:
            await send_screen(bot, user_id, screen)
        except RetryLater as error:
            await asyncio.sleep(min(error.retry_after, MAX_WAIT))
            await send_screen(bot, user_id, screen)
    except Unreachable:
        report.blocked.append(user_id)
    except MessengerError as error:
        logger.warning("Broadcast to %s failed: %s", user_id, error)
        report.failed += 1
    else:
        report.delivered += 1
        await asyncio.sleep(SEND_DELAY)
        return True
    await asyncio.sleep(SEND_DELAY)
    return False


def split_by_platform[T](
    targets: list[tuple[int, T]],
) -> tuple[list[tuple[int, T]], list[tuple[int, T]]]:
    """(Telegram people, Discord people) of `targets`, each keeping its order."""
    telegram = [t for t in targets if not is_discord(t[0])]
    return telegram, [t for t in targets if is_discord(t[0])]


def merge(first: Report, second: Report) -> Report:
    return Report(
        first.delivered + second.delivered,
        [*first.blocked, *second.blocked],
        first.failed + second.failed,
    )
