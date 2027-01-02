"""Main text rendering and keyboard builders for the main-admin «🤝 Сотрудники» panel."""

from shop_bot.db.models.staff import StaffMember
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.stats import GOODS
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.staff_ledger import Balances
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.staff.reports import (
    PERIOD_LABELS,
    StaffReport,
    fmt_bps,
    fmt_usd,
    fmt_usd_precise,
)

SECTION = "staff"
LINK_SECTION = "staff_lnk"
STATUS_BADGE = {"active": "🟢", "paused": "⏸", "archived": "🗄"}
GOODS_LABELS = {**dict(GOODS), "game_payout": "💸 Выводы игр"}


def stf(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm(SECTION, action, item_id, page, value)


def lnk(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm(LINK_SECTION, action, item_id, page, value)


def conversion_text(cohort_buyers: int, attributed: int) -> str:
    return f" ({round(cohort_buyers * 100 / attributed)}%)" if attributed else ""


def period_row(builder, period: str) -> Rows:
    keys = ("pay", "today", "d7", "d30", "all")
    return [
        [
            cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], builder(k))
            for k in keys[:3]
        ],
        [
            cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], builder(k))
            for k in keys[3:]
        ],
    ]


def staff_list_panel(
    items: list[tuple[StaffMember, Balances]],
    *,
    page: int,
    pages: int,
    show_archived: bool,
    note: str = "",
) -> Rendered:
    val = "arch" if show_archived else ""
    lines = [f"🤝 Сотрудники и ссылки (стр. {page}/{pages})"]
    if not items:
        lines.append("\nСотрудников пока нет. Нажмите «➕ Добавить сотрудника».")
    for m, b in items:
        badge = STATUS_BADGE.get(m.status, "•")
        rates = f"{fmt_bps(m.rate_shop_bps)}/{fmt_bps(m.rate_games_bps)}"
        lines.append(
            f"{badge} {m.name} ({rates}) · к выпл. {fmt_usd(b.available_micros)} · "
            f"холд {fmt_usd(b.pending_micros)}"
        )
    if note:
        lines += ["", note]
    rows: Rows = [[cb("➕ Добавить сотрудника", stf("add"), "success")]]
    rows += [
        [
            cb(
                f"{STATUS_BADGE.get(m.status, '•')} {m.name} · {fmt_usd(b.available_micros)}",
                stf("card", m.id, value="pay"),
            )
        ]
        for m, b in items
    ]
    if pages > 1:
        prev_cb = stf("list", 0, max(1, page - 1), val)
        next_cb = stf("list", 0, min(pages, page + 1), val)
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append(
        [
            cb("⚙️ Курсы и комиссии", stf("fx")),
            cb(
                "🙈 Скрыть архив" if show_archived else "🗄 Показать архив",
                stf("list", 0, 1, "" if show_archived else "arch"),
            ),
        ]
    )
    return panel("\n".join(lines), rows)


def _card_lines(report: StaffReport, period: str, note: str) -> list[str]:
    m, b, tr, mon = report.staff, report.balances, report.traffic, report.money
    win = f"{m.window_days} дн." if m.window_days else "пожизненно"
    deduct = "да" if m.deduct_payouts else "нет"
    conv = conversion_text(tr.cohort_buyers, tr.attributed)
    extra = (
        f" · спорн. {fmt_usd(mon.flagged_commission_micros)}"
        if mon.flagged_commission_micros
        else ""
    ) + (f" · корр. {fmt_usd(mon.adjust_micros, signed=True)}" if mon.adjust_micros else "")
    lines = [
        f"{STATUS_BADGE.get(m.status, '•')} {m.name} · 📅 {PERIOD_LABELS.get(period, period)}",
        f"Ставки: магазин {fmt_bps(m.rate_shop_bps)} · игры {fmt_bps(m.rate_games_bps)}",
        f"Холд: Stars {m.stars_hold_days} дн. · Crypto {m.crypto_hold_hours} ч · "
        f"окно: {win} · вычет игр: {deduct}",
        f"Кабинет (/staff): {'ID ' + str(m.telegram_id) if m.telegram_id else 'не привязан'}",
        "",
        f"👥 Новых: {tr.attributed} (купили {tr.cohort_buyers}{conv}) · "
        f"кликов +{tr.clicks_new}/повт.{tr.clicks_returning} · сайт {tr.web_visits}",
        f"🛒 Всего плательщиков за период: {mon.buyers_count} · оплат {mon.sales_count}",
        f"🛡 Качество: блок бота {tr.blocked} · бан {tr.banned} · мультиакк {tr.linked}",
        "",
        f"💰 Вал: ⭐ {mon.gross_stars} · 💵 ${mon.gross_cents / 100:.2f} · "
        f"чистая {fmt_usd(mon.net_usd_micros)}",
        f"↩️ Возвраты: {fmt_usd(mon.refund_usd_micros)} · выводы игр: {fmt_usd(mon.payout_deduct_micros)}",
        f"📈 Начислено (подтв.): {fmt_usd(mon.commission_micros, signed=True)}{extra}",
        "",
        f"✅ К выплате сейчас: {fmt_usd(b.available_micros)}",
        f"⏳ В ожидании (холд): {fmt_usd(b.pending_micros)}",
        f"⚠️ На проверке: {fmt_usd(b.flagged_micros)} ({report.pending_reviews})",
        f"💸 Выплачено всего: {fmt_usd(b.paid_out_micros)}",
    ]
    if report.by_goods:
        parts = [
            f"{GOODS_LABELS.get(k, k)} {fmt_usd(comm)}"
            for k, (_, comm) in sorted(report.by_goods.items())
        ]
        lines.append("📦 По товарам (ЗП): " + " · ".join(parts))
    return [*lines, "", note] if note else lines


def staff_card_panel(
    report: StaffReport, period: str, links_count: int, *, note: str = ""
) -> Rendered:
    m = report.staff
    rows: Rows = [
        *period_row(lambda p: stf("card", m.id, value=p), period),
        [
            cb(f"🔗 Ссылки ({links_count})", lnk("list", m.id)),
            cb("👥 Клиенты", stf("buyers", m.id, 1)),
        ],
        [
            cb("💵 Зафиксировать всё", stf("payall", m.id), "success"),
            cb("💵 Сумма ЗП", stf("payask", m.id)),
        ],
        [
            cb("📄 Excel (CSV)", stf("csv", m.id, value=period)),
            cb(f"⚠️ Проверка ({report.pending_reviews})", stf("review", m.id, 1)),
        ],
        [cb("⚙️ Настройки", stf("cfg", m.id)), cb("➕ Корректировка", stf("adj", m.id))],
        [cb("⬅️ К списку", stf("list"))],
    ]
    return panel("\n".join(_card_lines(report, period, note)), rows)


def pay_confirm_panel(staff: StaffMember, amount_micros: int, *, note: str = "") -> Rendered:
    shown = fmt_usd_precise(amount_micros)
    text = (
        f"💵 Подтверждение записи внешней выплаты\n\n"
        f"Сотрудник: {staff.name}\n"
        f"Сумма к фиксации: {shown}\n\n"
        "Кнопка только фиксирует факт внешней выплаты в учёте (перевод денег вы делаете отдельно). "
        "Если баланс изменился — бот попросит подтвердить новую сумму."
    )
    if note:
        text += f"\n\n{note}"
    token = f"{staff.payout_version}_{amount_micros}"
    rows: Rows = [
        [
            cb(
                f"✅ Зафиксировать {shown}",
                stf("payok", staff.id, value=token),
                "success",
            )
        ],
        [cb("⬅️ Отмена", stf("card", staff.id, value="pay"))],
    ]
    return panel(text, rows)


def staff_cfg_panel(m: StaffMember, *, note: str = "") -> Rendered:
    toggle_status = "▶️ Активировать" if m.status != "active" else "⏸ На паузу"
    deduct = "Вычет выводов игр: ВКЛ" if m.deduct_payouts else "Вычет выводов игр: ВЫКЛ"
    lines = [
        f"⚙️ Настройки: {m.name}",
        f"Статус: {m.status} · Telegram ID: {m.telegram_id or '—'}",
        f"Магазин: {fmt_bps(m.rate_shop_bps)} · Игры: {fmt_bps(m.rate_games_bps)}",
        f"Холд Stars: {m.stars_hold_days} дн. · Crypto: {m.crypto_hold_hours} ч",
        f"Окно атрибуции: {f'{m.window_days} дн.' if m.window_days else 'пожизненно'}",
        "Вычет игр влияет только на будущие выводы; возврат всегда снимает прежний вычет.",
    ]
    if note:
        lines += ["", note]
    rows: Rows = [
        [cb("% Магазин", stf("rshop", m.id)), cb("% Игры", stf("rgames", m.id))],
        [cb("⏳ Холд Stars", stf("shold", m.id)), cb("⏳ Холд Crypto", stf("chold", m.id))],
        [cb("📅 Окно дней", stf("win", m.id)), cb("👤 Telegram ID", stf("tg", m.id))],
        [cb(deduct, stf("deduct", m.id))],
        [cb(toggle_status, stf("pause", m.id)), cb("🗄 В архив", stf("arch", m.id), "danger")],
        [cb("⬅️ К карточке", stf("card", m.id, value="pay"))],
    ]
    return panel("\n".join(lines), rows)
