from __future__ import annotations

import html
from typing import Any

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.ui import event_bot, reply_hint, show
from shop_bot.handlers.user.copier_confirm import START_FREE, START_PAID, refresh_confirmation
from shop_bot.handlers.user.copier_filter import (
    CopierWizard,
    filter_prompt_screen,
    on_button,
    register_copier_filter,
)
from shop_bot.handlers.user.copier_start import on_confirm_start
from shop_bot.handlers.user.copier_status import channel_copier_view
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import (
    POOL,
    QUEUE,
    SAFETY_PRESETS,
    AccessError,
    check_source,
    parse_peer,
    preflight,
)
from shop_bot.services.copier.billing import refund
from shop_bot.services.errors import Notice
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


def extract_peer_from_msg(message: Message) -> str:
    if chat := getattr(message.forward_origin, "chat", None):
        if ch_id := getattr(chat, "id", None):
            return str(ch_id)
    if message.forward_from_chat and getattr(message.forward_from_chat, "id", None):
        return str(message.forward_from_chat.id)
    return (message.text or "").strip()


@view("copier_new")
async def copier_new_view(ctx: Ctx) -> Rendered:
    if not ctx.config.copier_configured:
        raise Notice("Копирование каналов недоступно: сервер не настроен.")
    await ctx.state.set_state(CopierWizard.waiting_source)
    await ctx.state.set_data(
        {
            "limit": None,
            "media": "all",
            "preset": "safe",
            "clear_mode": "none",
            "clear_target": False,
            "filter_data": None,
        }
    )
    return await compose(ctx.uow, "copier_source", admin=ctx.edit_mode)


async def target_prompt_screen(uow: Uow, admin: bool = False) -> Rendered:
    return await compose(uow, "copier_target", admin=admin)


async def on_source_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = extract_peer_from_msg(message)
    try:
        parse_peer(text)
    except Exception as exc:
        await reply_hint(
            message,
            f"❌ Неверный формат канала: {html.escape(str(exc))}\n\n"
            "Пожалуйста, отправьте ссылку на канал-источник вида <code>https://t.me/channel</code> или <code>@channel</code> (или перешлите пост из него).",
            parse_mode="HTML",
        )
        return
    try:
        await check_source(data["config"], text)
    except AccessError as exc:
        await reply_hint(
            message,
            f"❌ {html.escape(str(exc))}\n\nОтправьте канал-источник снова, либо нажмите «Отмена».",
            parse_mode="HTML",
        )
        return

    await state.update_data(source=text)
    await state.set_state(CopierWizard.waiting_target)
    await show(
        message, await target_prompt_screen(data["uow"], data["edit_mode"]), event_bot(message)
    )


async def on_target_input(message: Message, state: FSMContext, **data: Any) -> None:
    text = extract_peer_from_msg(message)
    try:
        parse_peer(text)
    except Exception as exc:
        await reply_hint(
            message,
            f"❌ Неверный формат канала: {html.escape(str(exc))}\n\n"
            "Пожалуйста, отправьте ссылку вида <code>https://t.me/my_channel</code>, инвайт-ссылку или ID (либо перешлите пост).",
            parse_mode="HTML",
        )
        return

    d = await state.get_data()
    clear_mode = d.get("clear_mode", "none")
    config = data["config"]
    try:
        writer = await preflight(
            event_bot(message),
            config,
            message.from_user.id if message.from_user else 0,
            text,
            need_delete=clear_mode != "none",
        )
    except AccessError as exc:
        await reply_hint(
            message,
            f"❌ {html.escape(str(exc))}\n\nИсправьте это и отправьте канал снова, либо нажмите «Отмена».",
            parse_mode="HTML",
        )
        return

    account = POOL.known_account(config) or (
        writer.label.lstrip("@") if writer.kind == "user" else None
    )
    await state.update_data(target=text, writer_kind=writer.kind, account=account)
    await state.set_state(CopierWizard.confirm)
    await refresh_confirmation(message, state, data)


async def on_toggle_limit(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    limits = [None, 50, 100, 500]
    idx = (limits.index(data.get("limit")) + 1) % len(limits) if data.get("limit") in limits else 0
    await refresh_confirmation(query, state, extra, limit=limits[idx])


async def on_toggle_media(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    medias = ["all", "photo", "text"]
    idx = (medias.index(data.get("media", "all")) + 1) % len(medias)
    await refresh_confirmation(query, state, extra, media=medias[idx])


async def on_toggle_clear(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    cur_mode = data.get("clear_mode")
    if not cur_mode:
        cur_mode = "all" if data.get("clear_target") else "none"

    if cur_mode == "none":
        await state.update_data(clear_mode="all", clear_target=True)
        await refresh_confirmation(query, state, extra)
    elif cur_mode == "all":
        await state.set_state(CopierWizard.waiting_clear_filter)
        await state.update_data(clear_mode="selective", clear_target=True)
        screen = await filter_prompt_screen(extra["uow"], extra["edit_mode"])
        await show(query, screen, event_bot(query), toast="Укажите фильтр для удаления")
    else:
        await state.update_data(clear_mode="none", clear_target=False, filter_data=None)
        await refresh_confirmation(query, state, extra)


async def on_toggle_preset(query: CallbackQuery, state: FSMContext, **extra: Any) -> None:
    data = await state.get_data()
    presets = list(SAFETY_PRESETS.keys())
    cur = data.get("preset", "safe")
    idx = (presets.index(cur) + 1) % len(presets) if cur in presets else 0
    await refresh_confirmation(query, state, extra, preset=presets[idx])


@view("copier_stop")
async def copier_stop_view(ctx: Ctx) -> Rendered:
    task = await ctx.uow.copier.get(ctx.arg)
    # Only the owner of a task (or an admin) may stop it: the id comes from a button anyone can forge.
    if task is None or (task.user_id != ctx.user_id and ctx.user_id not in ctx.config.admin_ids):
        raise Notice("Задача не найдена.")
    if task.status not in ("pending", "running"):
        raise Notice("Эта задача уже завершена.")
    queued = task.status == "pending"
    QUEUE.cancel(task.id)
    await ctx.uow.copier.finish(task.id, status="cancelled", error_message="Отменено пользователем")
    back = await refund(ctx.uow, task.id) if queued else 0  # it never started: the price returns
    await ctx.uow.commit()
    screen = await channel_copier_view(ctx)
    screen.toast = "Копирование останавливается..."
    if queued:
        screen.toast = "Задача убрана из очереди." + (
            f" {usd(back)} возвращены на баланс." if back else ""
        )
    return screen


def register(router: Router) -> None:
    router.message.register(on_source_input, CopierWizard.waiting_source)
    router.message.register(on_target_input, CopierWizard.waiting_target)
    register_copier_filter(router)
    router.callback_query.register(on_toggle_limit, F.data == "copier_toggle_limit")
    router.callback_query.register(on_toggle_media, F.data == "copier_toggle_media")
    router.callback_query.register(on_toggle_clear, F.data == "copier_toggle_clear")
    router.callback_query.register(on_toggle_preset, F.data == "copier_toggle_preset")
    on_button(router, on_confirm_start, START_FREE)
    router.callback_query.register(on_confirm_start, SysCb.filter(F.name == START_PAID))
