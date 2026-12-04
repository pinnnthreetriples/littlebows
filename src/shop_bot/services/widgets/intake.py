"""Every `widget_query` gets exactly one `answerWidgetQuery`, whatever happens.

Handlers of `dp.widget_query` RETURN the answer string and never call `.answer()` themselves.
`AnswerMiddleware` must be the first outer middleware registered on the event, so that it wraps
everything else (`ContextMiddleware` included), runs the chain under a timeout and answers once.
"""

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.dispatcher.event.bases import UNHANDLED
from aiogram.exceptions import TelegramAPIError
from aiogram.types import TelegramObject, WidgetQuery, WidgetQueryTypeData

from shop_bot.services.widgets.answers import (
    ANSWER_LIMIT_BYTES,
    FAILED,
    UNAVAILABLE,
    UNSUPPORTED,
    code_answer,
)

logger = logging.getLogger(__name__)

ANSWER_SECONDS = 5  # Telegram gives 15; the rest is left for the answer to travel

Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


class AnswerMiddleware(BaseMiddleware):
    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        if not isinstance(event, WidgetQuery):
            return await handler(event, data)
        if not isinstance(event.type, WidgetQueryTypeData):
            await _answer(event, code_answer(UNSUPPORTED))
            return None
        await _answer(event, await _run(handler, event, data))
        return None


async def _run(handler: Handler, event: WidgetQuery, data: dict[str, Any]) -> str:
    """What the chain returns as an answer: its string, or a code when it gave none."""
    try:
        async with asyncio.timeout(ANSWER_SECONDS):
            result = await handler(event, data)
    except TimeoutError:
        logger.warning("A widget query was not handled in %s s", ANSWER_SECONDS)
        return code_answer(FAILED)
    except Exception as error:
        logger.exception("A widget query failed: %s", type(error).__name__)
        return code_answer(FAILED)
    if result is None or result is UNHANDLED:  # nobody took the query
        return code_answer(UNAVAILABLE)
    if not isinstance(result, str):
        logger.warning("A widget handler returned %s, not a string", type(result).__name__)
        return code_answer(FAILED)
    if len(result.encode()) > ANSWER_LIMIT_BYTES:
        logger.warning("A widget answer of %d bytes is over the limit", len(result.encode()))
        return code_answer(FAILED)
    return result


async def _answer(query: WidgetQuery, text: str) -> None:
    try:
        await query.answer(text)
    except TelegramAPIError as error:
        logger.warning("answerWidgetQuery failed: %s", error)
