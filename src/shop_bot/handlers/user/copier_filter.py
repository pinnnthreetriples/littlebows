"""The copier wizard's states and the selective-delete filter: its prompt and its plan."""

from __future__ import annotations

import html
from collections.abc import Callable
from typing import Any

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.ui import event_bot, reply_hint, show
from shop_bot.handlers.user.copier_confirm import refresh_confirmation
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import parse_deletion_rules
from shop_bot.services.html_text import from_html
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


class CopierWizard(StatesGroup):
    waiting_source = State()
    waiting_target = State()
    waiting_clear_filter = State()
    confirm = State()


def on_button(router: Router, handler: Callable[..., Any], name: str) -> None:
    """A copier button: the raw callback of messages sent before the screens became editable,
    and the `sys:` action the editable button now carries."""
    router.callback_query.register(handler, F.data == name)
    router.callback_query.register(handler, SysCb.filter(F.name == name))


async def filter_prompt_screen(uow: Uow, admin: bool = False) -> Rendered:
    return await compose(uow, "copier_filter", admin=admin)


async def filter_summary_screen(uow: Uow, summary: str, admin: bool = False) -> Rendered:
    """The plan of the filter (HTML) above the screen's editable body."""
    head, entities = from_html(summary)
    return await compose(
        uow, "copier_filter_summary", head=f"{head}\n\n", head_entities=entities, admin=admin
    )


async def on_filter_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = (message.text or "").strip()
    try:
        filt = parse_deletion_rules(text)
    except ValueError as exc:
        await reply_hint(
            message,
            f"❌ <b>Ошибка в правилах:</b> {html.escape(str(exc))}\n\n"
            "Пожалуйста, проверьте формат и отправьте снова, либо нажмите «Назад».",
            parse_mode="HTML",
        )
        return

    await state.update_data(clear_mode="selective", clear_target=True, filter_data=filt.to_dict())
    screen = await filter_summary_screen(data["uow"], filt.format_summary(), data["edit_mode"])
    await show(message, screen, event_bot(message))


async def on_filter_confirm(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.set_state(CopierWizard.confirm)
    await refresh_confirmation(query, state, data, toast="Фильтр сохранён!")


async def on_filter_edit(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.set_state(CopierWizard.waiting_clear_filter)
    await show(query, await filter_prompt_screen(data["uow"], data["edit_mode"]), event_bot(query))


async def on_filter_cancel(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    await state.set_state(CopierWizard.confirm)
    await refresh_confirmation(
        query,
        state,
        data,
        toast="Выборочная очистка отменена",
        clear_mode="none",
        clear_target=False,
        filter_data=None,
    )


def register_copier_filter(router: Router) -> None:
    router.message.register(on_filter_input, CopierWizard.waiting_clear_filter, F.text)
    on_button(router, on_filter_confirm, "copier_filter_confirm")
    on_button(router, on_filter_edit, "copier_filter_edit")
    on_button(router, on_filter_cancel, "copier_filter_cancel")
