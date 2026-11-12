"""Takes `widget_query` updates, which aiogram 3.31 has no event type for.

`Update` keeps unknown fields in `model_extra`, but `Dispatcher._listen_update` drops an update
whose type it does not know. `WidgetDispatcher` picks the query out first, gives it the user
(`event_from_user`) and runs it through the observers, so `ContextMiddleware` sees it like any
other event. Every query gets an `answerWidgetQuery`, whatever happens on the way.
"""

import asyncio
import logging
from typing import Any

from aiogram import Dispatcher, Router
from aiogram.dispatcher.event.telegram import TelegramEventObserver
from aiogram.dispatcher.middlewares.user_context import EventContext
from aiogram.exceptions import TelegramAPIError
from aiogram.types import Update
from pydantic import ValidationError

from shop_bot.services.widgets.api import AnswerWidgetQuery, WidgetQuery, code_answer

logger = logging.getLogger(__name__)

WIDGET_QUERY = "widget_query"
ANSWER_SECONDS = 5  # Telegram gives 15; the rest is left for the answer to travel


def add_widget_observer(router: Router) -> TelegramEventObserver:
    observer = TelegramEventObserver(router=router, event_name=WIDGET_QUERY)
    router.observers[WIDGET_QUERY] = observer
    return observer


def allowed_updates(dp: Dispatcher) -> list[str]:
    """What polling asks Telegram for: every type with a handler, and always `widget_query`.

    Telegram sends only the listed types, so a query is never delivered without this."""
    return sorted({*dp.resolve_used_update_types(), WIDGET_QUERY})


class WidgetRouter(Router):
    """A router whose `widget_query` observer takes handlers like `message` does."""

    def __init__(self, *, name: str | None = None) -> None:
        super().__init__(name=name)
        self.widget_query = add_widget_observer(self)


class WidgetDispatcher(Dispatcher):
    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.widget_query = add_widget_observer(self)

    async def _listen_update(self, update: Update, **kwargs: Any) -> Any:
        raw = (update.model_extra or {}).get(WIDGET_QUERY)
        if raw is None:
            return await super()._listen_update(update, **kwargs)
        return await self._listen_widget_query(raw, kwargs)

    async def _listen_widget_query(self, raw: Any, kwargs: dict[str, Any]) -> None:
        bot = kwargs["bot"]
        try:
            query = WidgetQuery.model_validate(raw, context={"bot": bot})
        except ValidationError as error:
            # Field names only: the values are the user's data.
            fields = sorted({".".join(map(str, e["loc"])) for e in error.errors()})
            logger.warning("A widget query that does not parse, fields: %s", ", ".join(fields))
            await _answer_unparsed(bot, raw)
            return
        user, chat = query.from_user, query.chat
        kwargs.update(
            event_from_user=user,
            event_context=EventContext(chat=chat, user=user),
            **({"event_chat": chat} if chat is not None else {}),
        )
        result: Any = None
        try:
            async with asyncio.timeout(ANSWER_SECONDS):
                result = await self.propagate_event(WIDGET_QUERY, query, **kwargs)
        except Exception as error:
            logger.exception("A widget query failed: %s", type(error).__name__)
        await _answer_last(query, result)


async def _answer_last(query: WidgetQuery, result: Any) -> None:
    """The handler's text, or a refusal when it gave none (no handler, a block, an error)."""
    try:
        await query.answer(result if isinstance(result, str) else code_answer("unavailable"))
    except TelegramAPIError as error:
        logger.warning("answerWidgetQuery failed: %s", error)


async def _answer_unparsed(bot: Any, raw: Any) -> None:
    query_id = raw.get("id") if isinstance(raw, dict) else None
    if not isinstance(query_id, str):
        return
    try:
        await bot(AnswerWidgetQuery(widget_query_id=query_id, data=code_answer("invalid")))
    except TelegramAPIError as error:
        logger.warning("answerWidgetQuery failed: %s", error)
