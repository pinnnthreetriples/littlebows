import logging
from typing import Any

from aiogram import Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.context import Ctx, make_ctx, open_view, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.keyboards.callbacks import NavCb, NoopCb, SysCb
from shop_bot.services.i18n import mark, t
from shop_bot.services.render import Rendered

logger = logging.getLogger(__name__)

ADMIN_HINT = (
    "Не понял, к чему относится это сообщение. Чтобы что-то изменить, сначала нажмите "
    "нужную кнопку (например «😀 Иконка» или «✏️ Текст»), а потом присылайте. Админка: кнопка «⚙️ Админка» внизу или /admin"
)
CLIENT_HINT = mark("Пользуйтесь кнопками под сообщениями или нажмите /start.")


# Buttons under old support messages: the conversation is gone, the manager's link is not.
RETIRED_SUPPORT = (
    "support_write",
    "support_confirm",
    "support_stay",
    "support_history",
    "support_older",
    "support_entry",
    "support_text",
    "support_file",
)


@view(*RETIRED_SUPPORT)
async def retired_support(ctx: Ctx) -> Rendered:
    return await open_view(ctx, "support")


async def on_nav(query: CallbackQuery, callback_data: NavCb, **data: object) -> None:
    await run(query, make_ctx(query, data), callback_data.key)


async def on_sys(query: CallbackQuery, callback_data: SysCb, **data: object) -> None:
    await run(query, make_ctx(query, data, callback_data.arg), callback_data.name)


async def on_noop(query: CallbackQuery) -> None:
    await query.answer()


async def on_unknown_message(message: Message, state: FSMContext, **data: Any) -> None:
    logger.info(
        "Unrecognized message from %s: type=%s state=%s",
        message.from_user.id if message.from_user else 0,
        message.content_type,
        await state.get_state(),
    )
    await reply_hint(message, ADMIN_HINT if data.get("is_admin") else t(CLIENT_HINT))


async def on_unknown_callback(query: CallbackQuery) -> None:
    await query.answer(t("Эта кнопка устарела. Нажмите /start."), show_alert=True)


def register(router: Router) -> None:
    router.callback_query.register(on_nav, NavCb.filter())
    router.callback_query.register(on_sys, SysCb.filter())
    router.callback_query.register(on_noop, NoopCb.filter())


def register_fallback(router: Router) -> None:
    router.message.register(on_unknown_message)
    router.callback_query.register(on_unknown_callback)
