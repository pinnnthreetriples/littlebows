"""/staff self-view cabinet: shows only the employee's own links, metrics, and anonymized events."""

from datetime import UTC
from typing import Any

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import BufferedInputFile, CallbackQuery, Message

from shop_bot.db.models.staff import StaffMember
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import reply_hint, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import StaffCb
from shop_bot.services.commands import bot_username
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.staff.codes import bot_link, miniapp_link, site_link
from shop_bot.services.staff.reports import (
    EVENT_LABELS,
    PERIOD_LABELS,
    build_csv,
    build_report,
    buyer_alias,
    fmt_bps,
    fmt_usd,
    period_since,
)

NO_ACCESS = "Доступ к кабинету сотрудника не подключён."


def _cb(action: str = "home", item_id: int = 0, value: str = "") -> str:
    return StaffCb(action=action, item_id=item_id, value=value).pack()


async def _member(ctx: Ctx) -> StaffMember | None:
    found = await ctx.uow.staff.by_telegram(ctx.user_id)
    if found is None or found.status == "archived":
        return None
    return found


def _periods(period: str) -> Rows:
    keys = ("pay", "today", "d7", "d30", "all")
    return [
        [
            cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], _cb("home", value=k))
            for k in keys[:3]
        ],
        [
            cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], _cb("home", value=k))
            for k in keys[3:]
        ],
    ]


async def _home_screen(ctx: Ctx, staff: StaffMember, period: str) -> Rendered:
    period = period if period in PERIOD_LABELS else "pay"
    report = await build_report(ctx.uow, staff, period, utc_now(), ctx.config.tz)
    b, tr, mon = report.balances, report.traffic, report.money
    conv = f" ({round(mon.buyers_count * 100 / tr.attributed)}%)" if tr.attributed else ""
    lines = [
        f"💼 Кабинет сотрудника: {staff.name}",
        f"📅 Период: {PERIOD_LABELS[period]}",
        f"Ставки: магазин {fmt_bps(staff.rate_shop_bps)} · игры {fmt_bps(staff.rate_games_bps)}",
        "",
        f"👥 Новых людей: {tr.attributed} (кликов +{tr.clicks_new}/повт.{tr.clicks_returning}, сайт {tr.web_visits})",
        f"🛒 Покупателей: {mon.buyers_count}{conv} · оплат {mon.sales_count}",
        f"💰 Выручка (чистая): {fmt_usd(mon.net_usd_micros)}",
        f"📈 Начислено за период: {fmt_usd(mon.commission_micros, signed=True)}",
        "",
        f"✅ К выплате сейчас: {fmt_usd(b.available_micros)}",
        f"⏳ В ожидании (холд): {fmt_usd(b.pending_micros)}",
        f"💸 Выплачено всего: {fmt_usd(b.paid_out_micros)}",
    ]
    rows: Rows = [
        *_periods(period),
        [cb("🔗 Мои ссылки", _cb("links")), cb("📋 Операции", _cb("ops", value=period))],
        [cb("📄 Скачать CSV", _cb("csv", value=period))],
    ]
    return Rendered(text="\n".join(lines), rows=rows)


async def _links_screen(ctx: Ctx, staff: StaffMember) -> Rendered:
    links = await ctx.uow.staff.links_of(staff.id)
    name = await bot_username(ctx.bot)
    lines = [f"🔗 Мои ссылки ({len(links)})"]
    for item in links:
        badge = "🟢" if item.active else "⏸"
        title = f" — {item.title}" if item.title else ""
        lines.append(f"\n{badge} {item.code}{title}")
        lines.append(f"Бот: {bot_link(name, item.code)}")
        web_url = site_link(ctx.config.webapp_url, item.code)
        if web_url:
            lines.append(f"Сайт: {web_url}")
        app_url = miniapp_link(name, item.code)
        if app_url:
            lines.append(f"Игра: {app_url}")
    if not links:
        lines.append("\nСсылок пока нет — попросите владельца выдать вам ссылку.")
    return Rendered(
        text="\n".join(lines), rows=[[cb("⬅️ Назад", _cb("home", value="pay"))]], no_preview=True
    )


async def _ops_screen(ctx: Ctx, staff: StaffMember, period: str) -> Rendered:
    now = utc_now()
    since = await period_since(ctx.uow, staff.id, period, now, ctx.config.tz)
    entries = await ctx.uow.staff_ledger.entries(staff.id, since=since, limit=15)
    secret = ctx.config.bot_token.get_secret_value()
    lines = [f"📋 Последние операции ({PERIOD_LABELS.get(period, period)})"]
    if not entries:
        lines.append("\nОпераций за период нет.")
    for entry in entries:
        at = entry.created_at.replace(tzinfo=UTC).astimezone(ctx.config.tz).strftime("%d.%m %H:%M")
        who = buyer_alias(secret, staff.id, entry.buyer_id)
        kind = EVENT_LABELS.get(entry.event_type, entry.event_type)
        part = f" · {who}" if who else ""
        lines.append(f"• {at} · {kind}{part} · {fmt_usd(entry.commission_usd_micros, signed=True)}")
    return Rendered(text="\n".join(lines), rows=[[cb("⬅️ Назад", _cb("home", value=period))]])


async def _send_staff_csv(ctx: Ctx, staff: StaffMember, period: str) -> Rendered:
    now = utc_now()
    since = await period_since(ctx.uow, staff.id, period, now, ctx.config.tz)
    entries = await ctx.uow.staff_ledger.entries(staff.id, since=since)
    links = {item.id: item.code for item in await ctx.uow.staff.links_of(staff.id)}
    data = build_csv(
        entries,
        links,
        now,
        ctx.config.tz,
        reveal_buyers=False,
        secret=ctx.config.bot_token.get_secret_value(),
    )
    await ctx.uow.commit()
    await ctx.bot.send_document(
        ctx.user_id,
        BufferedInputFile(data, filename=f"my_stats_{period}_{now:%Y-%m-%d}.csv"),
        caption=f"Выгрузка ({PERIOD_LABELS.get(period, period)}), строк: {len(entries)}",
    )
    screen = await _home_screen(ctx, staff, period)
    screen.fresh = True
    return screen


async def on_staff_cmd(message: Message, **data: Any) -> None:
    ctx = make_ctx(message, data)
    staff = await _member(ctx)
    if staff is None:
        await reply_hint(message, NO_ACCESS)
        return
    screen = await _home_screen(ctx, staff, "pay")
    screen.fresh = True
    await show(message, screen, ctx)


async def on_staff_cb(query: CallbackQuery, callback_data: StaffCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    staff = await _member(ctx)
    if staff is None:
        await query.answer(NO_ACCESS, show_alert=True)
        return
    period = callback_data.value or "pay"
    if callback_data.action == "links":
        screen = await _links_screen(ctx, staff)
    elif callback_data.action == "ops":
        screen = await _ops_screen(ctx, staff, period)
    elif callback_data.action == "csv":
        screen = await _send_staff_csv(ctx, staff, period)
    else:
        screen = await _home_screen(ctx, staff, period)
    await show(query, screen, ctx)


def register(root: Router) -> None:
    router = Router(name="staff")
    router.message.register(on_staff_cmd, Command("staff"), F.from_user, F.chat.type == "private")
    router.callback_query.register(on_staff_cb, StaffCb.filter(), F.from_user)
    root.include_router(router)
