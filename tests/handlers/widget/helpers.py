"""Pieces shared by the video card tests: switching the card on, opening it, asking it things."""

import asyncio
import json
from itertools import count
from typing import Any

from aiogram import Bot, Dispatcher
from aiogram.types import Update
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.db.models.video_widget import VideoWidgetCard
from shop_bot.repos.uow import Uow
from shop_bot.services.widgets import actions
from shop_bot.services.widgets.api import AnswerWidgetQuery
from tests.handlers.harness import USER_ID, Chatter, RecordingSession

_ids = count(1)
ANSWER_OK = "ok"


async def settings(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, value)
        await uow.commit()


async def switch_on(maker: async_sessionmaker, pilot: tuple[int, ...] = (USER_ID,)) -> None:
    await settings(
        maker,
        video_widgets_enabled="1",
        video_widgets_pilot_ids=",".join(str(i) for i in pilot),
    )


async def open_card(client: Chatter, maker: async_sessionmaker) -> VideoWidgetCard:
    """The buyer taps «🎬 Купить видео»; the card the bot sent."""
    await switch_on(maker)
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    return await card(maker)


async def card(
    maker: async_sessionmaker, user_id: int = USER_ID, *statuses: str
) -> VideoWidgetCard:
    wanted = statuses or ("active",)
    async with maker() as session:
        stmt = select(VideoWidgetCard).where(
            VideoWidgetCard.user_id == user_id, VideoWidgetCard.status.in_(wanted)
        )
        found = (await session.scalars(stmt.order_by(VideoWidgetCard.id.desc()))).first()
    assert found is not None, f"карточки {wanted} нет"
    return found


def raw_query(
    data: str,
    *,
    user_id: int = USER_ID,
    chat_id: int | None = None,
    message_id: int,
    chat_type: str = "private",
    kind: str = "data",
) -> dict[str, Any]:
    chat = user_id if chat_id is None else chat_id
    return {
        "update_id": next(_ids),
        "widget_query": {
            "id": f"wq{next(_ids)}",
            "from": {"id": user_id, "is_bot": False, "first_name": "Тест", "language_code": "ru"},
            "chat": {"id": chat, "type": chat_type},
            "message_id": message_id,
            "chat_instance": "ci",
            "type": {"type": kind},
            "data": data,
        },
    }


async def ask(
    dp: Dispatcher, bot: Bot, data: str, *, message_id: int, **extra: Any
) -> dict[str, Any]:
    """What a widget asks, and the answer the bot gave it (an object; a refusal has just `code`)."""
    raw = raw_query(data, message_id=message_id, **extra)
    await dp.feed_update(bot, Update.model_validate(raw, context={"bot": bot}))
    return json.loads(answered(bot, raw["widget_query"]["id"]))


def answered(bot: Bot, query_id: str) -> str:
    assert isinstance(bot.session, RecordingSession)
    mine = [
        c
        for c in bot.session.calls
        if isinstance(c, AnswerWidgetQuery) and c.widget_query_id == query_id
    ]
    assert len(mine) == 1, f"запрос {query_id} получил {len(mine)} ответов"
    return mine[0].data or ""


async def settle_tasks() -> None:
    """Waits for the invoices the cards are making in the background."""
    pending = list(actions._tasks.values())  # the tests wait for the real tasks
    if pending:
        await asyncio.gather(*pending)


async def invoices(maker: async_sessionmaker) -> list[Invoice]:
    async with maker() as session:
        return list((await session.scalars(select(Invoice).order_by(Invoice.id))).all())


async def give_code(
    maker: async_sessionmaker, percent: int, code: str = "SALE", **changes: Any
) -> None:
    """A promo code for videos, applied by the buyer."""
    async with maker() as session:
        session.add(
            PromoCode(code=code, percent=percent, scopes=["video"], active=True, uses=0, **changes)
        )
        user = await session.get(User, USER_ID)
        assert user is not None
        user.promo_code = code
        await session.commit()
