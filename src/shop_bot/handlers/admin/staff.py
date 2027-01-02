"""«🤝 Сотрудники» section (main admin only): payroll, links, review queue, and CSV exports."""

import asyncio

from aiogram.types import BufferedInputFile

from shop_bot.db.models.staff import StaffMember
from shop_bot.handlers.admin.common import panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.staff_subview import (
    buyers_panel,
    link_card_panel,
    links_list_panel,
    reviews_panel,
)
from shop_bot.handlers.admin.staff_view import (
    LINK_SECTION,
    SECTION,
    lnk,
    pay_confirm_panel,
    staff_card_panel,
    staff_cfg_panel,
    staff_list_panel,
    stf,
)
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.staff_ledger import Balances
from shop_bot.services import admin_journal
from shop_bot.services.commands import bot_username
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.pagination import page_count, paginate
from shop_bot.services.render import Rendered
from shop_bot.services.staff.payouts import pay_salary, resolve_review
from shop_bot.services.staff.reports import (
    PERIOD_LABELS,
    build_csv,
    build_report,
    fmt_usd_precise,
    period_since,
)

STAFF_PER_PAGE = 10
LINKS_PER_PAGE = 10
REVIEWS_PER_PAGE = 8
BUYERS_PER_PAGE = 15
PROMPTS = {
    "add": (
        "staff_add",
        "Пришлите нового сотрудника в формате:\nИмя | % магазин | % игры\n\n"
        "Например: Иван | 50 | 20\nИли просто имя (ставки будут 0%, поменяете позже).",
    ),
    "rshop": ("staff_rate_shop", "Новый % за магазин (видео, доступ, премиум), от 0 до 100:"),
    "rgames": ("staff_rate_games", "Новый % за игры (попытки, звёзды игр), от 0 до 100:"),
    "shold": ("staff_hold", "Холд на оплаты Stars в днях (0–60, рекомендуем 22–23):"),
    "chold": ("staff_chold", "Холд на оплаты CryptoBot в часах (0–168, рекомендуем 24):"),
    "win": ("staff_window", "Окно атрибуции в днях (0 = пожизненно, 1–3650 = N дней):"),
    "tg": (
        "staff_tg",
        "Пришлите числовой Telegram ID, @тег или перешлите сообщение сотрудника "
        "(или 0 чтобы отвязать). Перед сохранением бот попросит подтверждение.",
    ),
    "payask": (
        "staff_payout",
        "Пришлите сумму внешней выплаты в USD (например: 25.50 или 25.50 | USDT TRC20):",
    ),
    "adj": (
        "staff_adjust",
        "Корректировка баланса в USD: сумма | комментарий\nНапример: +10 | премия или -5.50 | штраф",
    ),
}


async def _get_staff(ctx: Ctx, staff_id: int) -> StaffMember:
    member = await ctx.uow.staff.get(staff_id)
    if member is None:
        raise Notice("Сотрудник не найден.")
    return member


async def _list(ctx: Ctx, show_archived: bool, page_no: int = 1, note: str = "") -> Rendered:
    now = utc_now()
    all_members = await ctx.uow.staff.all(include_archived=show_archived)
    page = paginate(all_members, page_no, STAFF_PER_PAGE)
    balances = await ctx.uow.staff_ledger.balances_by_staff([m.id for m in page.items], now)
    items = [(m, balances.get(m.id, Balances())) for m in page.items]
    return staff_list_panel(
        items, page=page.number, pages=page.total, show_archived=show_archived, note=note
    )


async def _card(ctx: Ctx, staff_id: int, period: str, note: str = "") -> Rendered:
    period = period if period in PERIOD_LABELS else "pay"
    member = await _get_staff(ctx, staff_id)
    report = await build_report(ctx.uow, member, period, utc_now(), ctx.config.tz)
    links = await ctx.uow.staff.links_of(member.id)
    return staff_card_panel(report, period, len(links), note=note)


async def _fx_panel(ctx: Ctx) -> Rendered:
    s_in = await ctx.uow.settings.get_int("staff_stars_in_micros")
    s_out = await ctx.uow.settings.get_int("staff_stars_out_micros")
    fee = await ctx.uow.settings.get_int("staff_crypto_fee_bps")
    text = (
        "⚙️ Глобальные курсы и комиссии для расчёта ЗП\n\n"
        f"• 1 ⭐ вход (Fragment): ${s_in / 1_000_000:.4f} ({s_in} микро-$)\n"
        f"• 1 ⭐ вывод игр: ${s_out / 1_000_000:.4f} ({s_out} микро-$)\n"
        f"• Комиссия CryptoBot: {fee / 100:.2f}% ({fee} bps)\n\n"
        "Новые значения действуют на будущие оплаты и не меняют прошлые начисления."
    )
    rows = [[cb("✏️ Изменить курсы", stf("fxedit"))], [cb("⬅️ К списку", stf("list"))]]
    return panel(text, rows)


async def _send_csv(ctx: Ctx, staff_id: int, period: str) -> Rendered:
    member = await _get_staff(ctx, staff_id)
    now = utc_now()
    since = await period_since(ctx.uow, member.id, period, now, ctx.config.tz)
    entries, truncated = await ctx.uow.staff_reports.entries_for_csv(member.id, since=since)
    links = {item.id: item.code for item in await ctx.uow.staff.links_of(member.id)}
    await ctx.uow.commit()
    secret = ctx.config.bot_token.get_secret_value()
    data = await asyncio.to_thread(
        build_csv, entries, links, now, ctx.config.tz, reveal_buyers=True, secret=secret
    )
    warn = (
        f"\n⚠️ Показаны последние {len(entries)} строк — выберите короче период."
        if truncated
        else ""
    )
    label = PERIOD_LABELS.get(period, period)
    await ctx.bot.send_document(
        ctx.user_id,
        BufferedInputFile(data, filename=f"staff_{member.id}_{period}_{now:%Y-%m-%d}.csv"),
        caption=f"Ведомость: {member.name} ({label}), строк: {len(entries)}{warn}",
    )
    screen = await _card(ctx, member.id, period, f"📄 Ведомость отправлена выше.{warn}")
    screen.fresh = True
    return screen


async def _handle_toggle(ctx: Ctx, member: StaffMember, action: str) -> Rendered:
    if action == "deduct":
        member.deduct_payouts = not member.deduct_payouts
        admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: вычет игр")
        return staff_cfg_panel(member, note="✅ Сохранено.")
    if action == "pause":
        member.status = "active" if member.status != "active" else "paused"
        admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: {member.status}")
        return staff_cfg_panel(member, note=f"✅ Статус: {member.status}.")
    member.status = "archived"
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: архив")
    return await _list(ctx, False, 1, f"🗄 {member.name} перемещён в архив.")


async def _pay_all_ask(ctx: Ctx, staff_id: int) -> Rendered:
    member = await _get_staff(ctx, staff_id)
    bal = await ctx.uow.staff_ledger.balances(member.id, utc_now())
    if bal.available_micros <= 0:
        raise Notice("К выплате сейчас $0.00.")
    return pay_confirm_panel(member, bal.available_micros)


async def _pay_all_confirm(ctx: Ctx, staff_id: int, token: str) -> Rendered:
    ver_s, _, amt_s = token.partition("_")
    if not (ver_s.isdigit() and amt_s.isdigit()):
        raise Notice("Устаревшая кнопка подтверждения. Откройте карточку заново.")
    member, expected_ver, expected_amt = await _get_staff(ctx, staff_id), int(ver_s), int(amt_s)
    bal = await ctx.uow.staff_ledger.balances(member.id, utc_now())
    if member.payout_version != expected_ver or bal.available_micros != expected_amt:
        if bal.available_micros <= 0:
            return await _card(ctx, member.id, "pay", "⚠️ Сумма изменилась: сейчас к выплате $0.00.")
        note = "⚠️ Баланс изменился с момента открытия кнопки — подтвердите новую сумму."
        return pay_confirm_panel(member, bal.available_micros, note=note)
    await pay_salary(
        ctx.uow,
        member.id,
        expected_amt,
        "полная выплата",
        expected_version=expected_ver,
        expected_available=expected_amt,
    )
    return await _card(
        ctx, member.id, "pay", f"✅ Выплата {fmt_usd_precise(expected_amt)} зафиксирована."
    )


async def _confirm_tg(ctx: Ctx, staff_id: int, value: str) -> Rendered:
    if not value.isdigit():
        raise Notice("Неверный идентификатор Telegram.")
    tg_id = int(value)
    member = await _get_staff(ctx, staff_id)
    other = await ctx.uow.staff.by_telegram(tg_id)
    if other is not None and other.id != member.id:
        raise Notice(f"Этот Telegram уже привязан к сотруднику «{other.name}».")
    member.telegram_id = tg_id
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: tg={tg_id}")
    return staff_cfg_panel(member, note=f"✅ Привязан Telegram ID {tg_id}.")


async def _review_view(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("revok", "revno"):
        entry_id = int(data.value) if data.value.isdigit() else 0
        await resolve_review(ctx.uow, entry_id, approve=data.action == "revok")
    member = await _get_staff(ctx, data.item_id)
    total = await ctx.uow.staff_ledger.pending_reviews_count(member.id)
    pages = page_count(total, REVIEWS_PER_PAGE)
    page = min(max(data.page, 1), pages)
    rows = await ctx.uow.staff_ledger.pending_reviews(
        member.id, limit=REVIEWS_PER_PAGE, offset=(page - 1) * REVIEWS_PER_PAGE
    )
    return reviews_panel(member, rows, total, page, pages, ctx.config.tz)


async def _buyers_view(ctx: Ctx, data: AdmCb) -> Rendered:
    member = await _get_staff(ctx, data.item_id)
    total, buyers = await ctx.uow.staff.recent_buyers(
        member.id, BUYERS_PER_PAGE, (data.page - 1) * BUYERS_PER_PAGE
    )
    return buyers_panel(
        member, buyers, data.page, page_count(total, BUYERS_PER_PAGE), ctx.config.tz
    )


async def _ask_field(ctx: Ctx, data: AdmCb) -> Rendered:
    kind, prompt = PROMPTS[data.action]
    if data.action == "add":
        return await ask(ctx, kind, prompt, stf("list"))
    member = await _get_staff(ctx, data.item_id)
    cfg_fields = ("rshop", "rgames", "shold", "chold", "win", "tg")
    back = (
        stf("cfg", member.id) if data.action in cfg_fields else stf("card", member.id, value="pay")
    )
    return await ask(ctx, kind, f"{member.name}: {prompt}", back, staff_id=member.id)


async def _cfg_view(ctx: Ctx, staff_id: int) -> Rendered:
    return staff_cfg_panel(await _get_staff(ctx, staff_id))


async def _handle_action(ctx: Ctx, data: AdmCb) -> Rendered:
    act, sid = data.action, data.item_id
    if act in PROMPTS:
        return await _ask_field(ctx, data)
    if act == "fx":
        return await _fx_panel(ctx)
    if act == "fxedit":
        prompt = "Пришлите 3 числа через пробел:\nвход_микро$ выход_микро$ комиссия_bps\nПример: 13000 15000 300"
        return await ask(ctx, "staff_fx", prompt, stf("fx"))
    if act in ("deduct", "pause", "arch"):
        return await _handle_toggle(ctx, await _get_staff(ctx, sid), act)
    if act in ("review", "revok", "revno"):
        return await _review_view(ctx, data)
    handlers = {
        "card": lambda: _card(ctx, sid, data.value or "pay"),
        "cfg": lambda: _cfg_view(ctx, sid),
        "payall": lambda: _pay_all_ask(ctx, sid),
        "payok": lambda: _pay_all_confirm(ctx, sid, data.value),
        "tgok": lambda: _confirm_tg(ctx, sid, data.value),
        "csv": lambda: _send_csv(ctx, sid, data.value or "pay"),
        "buyers": lambda: _buyers_view(ctx, data),
    }
    fn = handlers.get(act)
    return await fn() if fn is not None else await _list(ctx, data.value == "arch", data.page)


@section(SECTION)
async def staff_section(ctx: Ctx, data: AdmCb) -> Rendered:
    return await _handle_action(ctx, data)


@section(LINK_SECTION)
async def staff_links_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "add":
        member = await _get_staff(ctx, data.item_id)
        prompt = (
            f"{member.name}: пришлите код новой ссылки (и опционально название через |).\n"
            "Например: ivan_tt | TikTok реклама"
        )
        return await ask(ctx, "staff_link_add", prompt, lnk("list", member.id), staff_id=member.id)
    if data.action in ("card", "toggle"):
        link = await ctx.uow.staff.get_link(data.item_id)
        if link is None:
            raise Notice("Ссылка не найдена.")
        if data.action == "toggle":
            link.active = not link.active
            state = "вкл" if link.active else "выкл"
            admin_journal.note(ctx.uow, ctx.user_id, "staff_link", f"{link.code}: {state}")
        staff = await _get_staff(ctx, link.staff_id)
        period = data.value if data.value in PERIOD_LABELS else "all"
        report = await build_report(
            ctx.uow, staff, period, utc_now(), ctx.config.tz, link_id=link.id
        )
        site_base = ctx.config.site_url or ctx.config.webapp_url
        return link_card_panel(staff, link, report, period, await bot_username(ctx.bot), site_base)
    staff = await _get_staff(ctx, data.item_id)
    page = paginate(await ctx.uow.staff.links_of(staff.id), data.page, LINKS_PER_PAGE)
    return links_list_panel(staff, page.items, page=page.number, pages=page.total)
