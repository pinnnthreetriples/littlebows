from __future__ import annotations

import html
from typing import Any

from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery

from shop_bot.handlers.context import make_ctx, open_view, run
from shop_bot.handlers.ui import show
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.copier import QUEUE, SAFETY_PRESETS, AccessError, preflight
from shop_bot.services.copier.billing import Bill, create_charged, quote
from shop_bot.services.html_text import from_html
from shop_bot.services.live_screen import hint
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


def _started_tail(fsm_data: dict[str, Any], mode_label: str, writer_kind: str) -> str:
    preset_label = SAFETY_PRESETS.get(fsm_data.get("preset", "safe"), SAFETY_PRESETS["safe"]).label
    return (
        f"• Источник: <code>{fsm_data['source']}</code>\n"
        f"• Назначение: <code>{fsm_data['target']}</code>\n"
        f"• Режим: <b>{mode_label}</b>\n"
        f"• Публикует: <b>{'аккаунт' if writer_kind == 'user' else 'бот'}</b>\n"
        f"• Режим защиты: <b>{preset_label}</b>\n\n"
        "Отслеживать статус можно в разделе «Скрипты» ➔ «Копирование каналов»."
    )


async def started_screen(
    ctx: Any, fsm_data: dict[str, Any], mode_label: str, position: int, writer_kind: str
) -> Rendered:
    """«Запущено» (`copier_started`) or, when the job waits, «в очереди» (`copier_queued`) with
    its place above the body; the task's parameters follow the body."""
    tail, tail_entities = from_html(_started_tail(fsm_data, mode_label, writer_kind))
    if not position:
        return await compose(
            ctx.uow, "copier_started", tail=tail, tail_entities=tail_entities, admin=ctx.edit_mode
        )
    head, head_entities = from_html(f"⏳ <b>Задача в очереди, позиция {position}.</b>")
    return await compose(
        ctx.uow,
        "copier_queued",
        head=f"{head}\n",
        head_entities=head_entities,
        tail=tail,
        tail_entities=tail_entities,
        admin=ctx.edit_mode,
    )


def _short_tail(bill: Bill) -> str:
    return (
        f"• Стоимость: <b>{usd(bill.price_cents)}</b>\n"
        f"• Ваш баланс: <b>{usd(bill.balance_cents)}</b>\n"
        f"• Не хватает: <b>{usd(bill.price_cents - bill.balance_cents)}</b>\n\n"
        "Пополните баланс и начните копирование заново."
    )


async def spawn_copier_task(
    ctx: Any, fsm_data: dict[str, Any], price_cents: int, writer_kind: str | None = None
) -> tuple[str, int]:
    """Stores the job with all its parameters and its price (debited in the same transaction),
    queues it. Returns (mode label, queue position); InsufficientFunds keeps nothing."""
    clear_mode = fsm_data.get("clear_mode", "all" if fsm_data.get("clear_target") else "none")
    task = await create_charged(
        ctx.uow,
        ctx.user_id,
        price_cents,
        source=fsm_data["source"],
        target=fsm_data["target"],
        limit_count=fsm_data.get("limit"),
        media_filter=fsm_data.get("media", "all"),
        preset=fsm_data.get("preset", "safe"),
        clear_mode=clear_mode,
        filter_data=fsm_data.get("filter_data") if clear_mode == "selective" else None,
        writer_kind=writer_kind,
    )
    await ctx.uow.commit()
    position = QUEUE.enqueue(task.id)
    labels = {"all": "Полная очистка (замена)", "selective": "Выборочная очистка"}
    return labels.get(clear_mode, "Дополнение"), position


async def _not_enough(query: CallbackQuery, ctx: Any, bill: Bill) -> None:
    tail, entities = from_html(_short_tail(bill))
    screen = await compose(
        ctx.uow, "copier_short", tail=tail, tail_entities=entities, admin=ctx.edit_mode
    )
    await query.answer()
    await show(query, screen, ctx.bot)


async def on_confirm_start(query: CallbackQuery, state: FSMContext, **data: Any) -> None:
    fsm_data = await state.get_data()
    source, target = fsm_data.get("source"), fsm_data.get("target")
    if not source or not target:
        await query.answer("Данные устарели. Начните заново.", show_alert=True)
        return

    data["state"] = state
    ctx = make_ctx(query, data)
    if await ctx.uow.copier.active_for_user(ctx.user_id) is not None:
        await state.clear()
        await query.answer(
            "У вас уже есть задача копирования: дождитесь её окончания.", show_alert=True
        )
        await run(query, ctx, "channel_copier")
        return

    clear_mode = fsm_data.get("clear_mode", "all" if fsm_data.get("clear_target") else "none")
    try:
        # Authoritative check: who is asking, and who will publish (needs delete rights when replacing).
        writer = await preflight(
            ctx.bot, ctx.config, ctx.user_id, target, need_delete=clear_mode != "none"
        )
    except AccessError as exc:
        await query.answer()
        await hint(ctx.bot, ctx.user_id, f"❌ {html.escape(str(exc))}", parse_mode="HTML")
        return
    if await ctx.uow.copier.active_for_user(ctx.user_id) is not None:
        await state.clear()
        await query.answer("У вас уже есть задача копирования!", show_alert=True)
        await run(query, ctx, "channel_copier")
        return

    bill = await quote(ctx.uow, ctx.config, ctx.user_id)
    try:
        mode_label, position = await spawn_copier_task(ctx, fsm_data, bill.price_cents, writer.kind)
    except InsufficientFunds:
        await _not_enough(query, ctx, bill)
        return
    await state.clear()
    screen = await open_view(ctx, "channel_copier")
    started = await started_screen(ctx, fsm_data, mode_label, position, writer.kind)
    # The status screen's buttons; in edit mode its admin row (the last) gives way to this one's.
    started.rows = [*(screen.rows[:-1] if ctx.edit_mode else screen.rows), *started.rows]
    started.toast = "Копирование запущено!" if not position else "Задача поставлена в очередь"
    # Live like the status screen: the updater started by open_view turns it into the progress.
    started.live = screen.live
    await show(query, started, ctx.bot)
