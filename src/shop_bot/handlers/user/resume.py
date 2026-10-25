"""The open-invoice limit screen: continue paying an existing invoice or cancel and start over."""

from datetime import timedelta

from aiogram import Router
from aiogram.types import CallbackQuery

from shop_bot.db.models.shop import TopUp
from shop_bot.handlers.context import Ctx, make_ctx, open_view, run, view
from shop_bot.handlers.user.invoice import SCREEN, invoice_admin_rows, invoice_screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import CancelOpenCb, ResumeCb, SysCb, TopUpMethod
from shop_bot.payments.credit import Credit
from shop_bot.services import throttle, topup_cancel
from shop_bot.services.errors import Notice
from shop_bot.services.money import money
from shop_bot.services.notify import topup_credited, topup_underpaid
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered
from shop_bot.services.screens import compose
from shop_bot.services.topup import (
    OPEN_INVOICES_MAX,
    REUSE_MIN_LEFT,
    minutes_left,
    new_topup,
    open_topups,
    time_left,
)

GONE = "Этот счёт уже недоступен. Откройте пополнение заново."
BUSY = "Уже обрабатываем ваш запрос."
SHOWN_MAX = 3


def resumable(topup: TopUp, minutes: int) -> bool:
    """With a payment link and enough lifetime that the link will not die in the tap."""
    return (
        topup.status == "pending"
        and bool(topup.pay_url)
        and time_left(topup, minutes) >= REUSE_MIN_LEFT
    )


def _resume_row(topup: TopUp) -> list[BtnSpec]:
    label = f"💳 Продолжить оплату {usd(topup.amount_cents)}"
    return [cb(label, ResumeCb(topup_id=topup.id).pack(), look="pay_resume")]


async def limit_screen(ctx: Ctx, cents: int, method: TopUpMethod) -> Rendered:
    fmt = await money(ctx.uow)
    minutes = await ctx.uow.settings.get_int("invoice_minutes")
    every = await open_topups(ctx.uow, ctx.user_id)
    shown = [t for t in every if resumable(t, minutes)][:SHOWN_MAX]
    lines = ["У вас есть неоплаченные счета:" if shown else "Неоплаченные счета скоро истекут."]
    for topup in shown:
        line = f"• {fmt(topup.amount_cents)}"
        if topup.method != "stars":
            line += f" — действует ещё {minutes_left(topup, minutes)} мин"
        lines.append(line)
    rendered = await compose(ctx.uow, SCREEN, body=("", []), tail="\n".join(lines))
    label = "Отменить все и создать" if len(every) > 1 else "Отменить и создать"
    cancel = CancelOpenCb(cents=cents, method=method).pack()
    rendered.rows = [
        *[_resume_row(t) for t in shown],
        [cb(f"✖️ {label} на {usd(cents)}", cancel, look="pay_cancel")],
        [cb("⬅️ Другой способ", SysCb(name="topup").pack(), look="pay_back")],
        *rendered.rows,
    ]
    if ctx.edit_mode:
        rendered.rows.extend(await invoice_admin_rows(ctx))
    return rendered


@view("topup_resume")
async def resume_view(ctx: Ctx) -> Rendered:
    topup = await ctx.uow.topups.get(ctx.arg)
    minutes = await ctx.uow.settings.get_int("invoice_minutes")
    if topup is None or topup.user_id != ctx.user_id or topup.status != "pending":
        raise Notice(GONE)
    if topup.method != "stars" and time_left(topup, minutes) <= timedelta(0):
        raise Notice(GONE)
    return await invoice_screen(ctx, topup)


async def _credited(ctx: Ctx, found: list[tuple[TopUp, Credit]]) -> Rendered:
    for topup, done in found:
        if done.result == "paid":
            await topup_credited(ctx.bot, ctx.config, ctx.uow, topup)
        else:
            await topup_underpaid(ctx.bot, ctx.config, ctx.uow, topup, done)
    return await open_view(ctx, "profile")


async def _replace(ctx: Ctx, cents: int, method: TopUpMethod) -> Rendered:
    every = await open_topups(ctx.uow, ctx.user_id)
    if len(every) >= OPEN_INVOICES_MAX:
        found = await topup_cancel.credit_paid(ctx.uow, ctx.config, every)
        if not found:
            found = await topup_cancel.cancel_all(ctx.uow, ctx.config, ctx.user_id)
        if found:
            return await _credited(ctx, found)
    else:
        # Below the limit this is a repeated tap on a stale screen: show the invoice it made.
        minutes = await ctx.uow.settings.get_int("invoice_minutes")
        for topup in every:
            if topup.method == method and topup.amount_cents == cents and resumable(topup, minutes):
                return await invoice_screen(ctx, topup)
    topup = await new_topup(ctx.uow, ctx.config, ctx.user_id, cents, method, ctx.stars_bot)
    return await invoice_screen(ctx, topup)


@view("topup_cancel")
async def cancel_view(ctx: Ctx) -> Rendered:
    method = await ctx.get("topup_method", "cryptobot")
    if not topup_cancel.try_enter(ctx.user_id):
        raise Notice(BUSY)
    try:
        throttle.cooldown("topup_cancel", ctx.user_id)
        return await _replace(ctx, ctx.arg, method)
    finally:
        topup_cancel.leave(ctx.user_id)


async def on_resume(query: CallbackQuery, callback_data: ResumeCb, **data: object) -> None:
    await run(query, make_ctx(query, data, callback_data.topup_id), "topup_resume")


async def on_cancel(query: CallbackQuery, callback_data: CancelOpenCb, **data: object) -> None:
    ctx = make_ctx(query, data, callback_data.cents)
    await ctx.put(topup_method=callback_data.method)
    await run(query, ctx, "topup_cancel")


def register(router: Router) -> None:
    router.callback_query.register(on_resume, ResumeCb.filter())
    router.callback_query.register(on_cancel, CancelOpenCb.filter())
