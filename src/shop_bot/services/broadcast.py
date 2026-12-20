import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import InlineKeyboardMarkup

from shop_bot.services.actions import valid_url
from shop_bot.services.i18n import BASE, chain
from shop_bot.services.live_screen import take_over
from shop_bot.services.render import BtnSpec, Rows

logger = logging.getLogger(__name__)
SEND_DELAY = 0.05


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
