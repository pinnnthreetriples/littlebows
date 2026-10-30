import logging
from typing import Any

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.context import make_ctx, open_view, run
from shop_bot.handlers.ui import reply_hint, show
from shop_bot.keyboards.callbacks import NavCb, NoopCb, SysCb
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.looks import apply_looks

logger = logging.getLogger(__name__)

ADMIN_HINT = (
    "Не понял, к чему относится это сообщение. Чтобы что-то изменить, сначала нажмите "
    "нужную кнопку (например «😀 Иконка» или «✏️ Текст»), а потом присылайте. Админка: кнопка «⚙️ Админка» внизу или /admin"
)
STALE_TOPUP = mark("Кнопка устарела — откройте пополнение заново.")
STALE_TOPUP_DATA = r"^(am|pc|pr):"  # the top-up buttons: AmountCb, CancelOpenCb, ResumeCb
CLIENT_HINT = mark("Пользуйтесь кнопками под сообщениями или нажмите /start.")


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


async def on_stale_topup(query: CallbackQuery, **data: object) -> None:
    """An old amount or cancel button (made when the method was still "crypto") no longer unpacks."""
    ctx = make_ctx(query, data)
    try:
        screen = await open_view(ctx, "topup")
    except Notice:
        await query.answer(t(STALE_TOPUP), show_alert=True)
        return
    await show(query, await apply_looks(ctx.uow, screen), ctx.bot, toast=t(STALE_TOPUP))


def register(router: Router) -> None:
    router.callback_query.register(on_nav, NavCb.filter())
    router.callback_query.register(on_sys, SysCb.filter())
    router.callback_query.register(on_noop, NoopCb.filter())


def register_fallback(router: Router) -> None:
    router.message.register(on_unknown_message)
    router.callback_query.register(on_stale_topup, F.data.regexp(STALE_TOPUP_DATA))
    router.callback_query.register(on_unknown_callback)
