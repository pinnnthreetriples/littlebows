"""The message a user gets when their copy finishes."""

from __future__ import annotations

import logging
from typing import Any

from aiogram import Bot

from shop_bot.services.copier.filter import DeletionFilter
from shop_bot.services.live_screen import notify

logger = logging.getLogger(__name__)


async def send_job_report(
    bot: Bot,
    user_id: int,
    source: str,
    target: str,
    result: dict[str, Any],
    clear_mode: str = "none",
    deletion_filter: DeletionFilter | None = None,
    writer_label: str | None = None,
) -> None:
    cleared_line = ""
    cleared_cnt = result.get("cleared", 0)
    if cleared_cnt > 0 or clear_mode in ("all", "selective"):
        if clear_mode == "selective":
            cleared_line = f"• Очищено старых постов (выборочно): <b>{cleared_cnt}</b>\n"
        else:
            cleared_line = f"• Очищено старых постов: <b>{cleared_cnt}</b>\n"
    stripped = result.get("emoji_stripped", 0)
    stripped_line = f"\n• Постов без премиум-эмодзи: <b>{stripped}</b>" if stripped > 0 else ""
    writer_line = f"• Опубликовал: <b>{writer_label}</b>\n" if writer_label else ""
    msg_text = (
        "🎉 <b>Копирование канала завершено!</b>\n\n"
        f"• Источник: <code>{source}</code>\n"
        f"• Назначение: <code>{target}</code>\n"
        f"{writer_line}"
        f"{cleared_line}"
        f"• Скопировано постов: <b>{result['copied']}</b>\n"
        f"• Ошибок: <b>{result['failed']}</b>\n"
        f"• Пропущено (без медиа/шум): <b>{result['skipped']}</b>"
        f"{stripped_line}"
    )
    if clear_mode == "selective" and deletion_filter is not None:
        msg_text += f"\n\n{deletion_filter.format_summary()}"
    try:
        await notify(bot, user_id, msg_text, parse_mode="HTML")
    except Exception as exc:
        logger.error("Failed to notify user %d about completion: %s", user_id, exc)
