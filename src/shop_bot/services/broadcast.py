import asyncio
import logging
from dataclasses import dataclass, field

from aiogram import Bot
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import InlineKeyboardMarkup

from shop_bot.services.actions import valid_url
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
        blocked = len(self.blocked)
        return (
            f"Рассылка завершена. Доставлено: {self.delivered}, "
            f"заблокировали бота: {blocked}, ошибок: {self.failed}."
        )


def parse_link_buttons(text: str) -> Rows:
    rows: Rows = []
    for line in text.splitlines():
        label, _, url = (part.strip() for part in line.partition("|"))
        if not label or not valid_url(url):
            raise ValueError(line)
        rows.append([BtnSpec(text=label[:64], url=url)])
    return rows


async def _copy(
    bot: Bot, user_id: int, chat_id: int, message_id: int, markup: InlineKeyboardMarkup | None
) -> None:
    try:
        sent = await bot.copy_message(user_id, chat_id, message_id, reply_markup=markup)
    except TelegramRetryAfter as error:
        await asyncio.sleep(error.retry_after)
        sent = await bot.copy_message(user_id, chat_id, message_id, reply_markup=markup)
    # The post takes the place of the client's screen; the author's chat keeps its broadcast panel.
    if user_id != chat_id:
        await take_over(bot, user_id, sent.message_id)


async def send_all(
    bot: Bot,
    user_ids: list[int],
    chat_id: int,
    message_id: int,
    markup: InlineKeyboardMarkup | None,
) -> Report:
    report = Report()
    for user_id in user_ids:
        try:
            await _copy(bot, user_id, chat_id, message_id, markup)
            report.delivered += 1
        except TelegramForbiddenError:
            report.blocked.append(user_id)
        except Exception as error:
            logger.exception("Broadcast to %s failed: %s", user_id, error)
            report.failed += 1
        await asyncio.sleep(SEND_DELAY)
    return report
