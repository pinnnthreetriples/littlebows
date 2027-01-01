"""Text rendering and keyboard builders for the main-admin «🤝 Сотрудники» panel."""

from datetime import UTC
from zoneinfo import ZoneInfo

from shop_bot.db.models.staff import StaffLedger, StaffLink, StaffMember
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.stats import GOODS
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.staff import AttributedBuyer
from shop_bot.repos.staff_ledger import Balances
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.staff.codes import bot_link, miniapp_link, site_link
from shop_bot.services.staff.reports import (
    EVENT_LABELS,
    FLAG_LABELS,
    PERIOD_LABELS,
    StaffReport,
    fmt_bps,
    fmt_usd,
)

SECTION = "staff"
LINK_SECTION = "staff_lnk"
STATUS_BADGE = {"active": "🟢", "paused": "⏸", "archived": "🗄"}
GOODS_LABELS = dict(GOODS)


def stf(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm(SECTION, action, item_id, page, value)


def lnk(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm(LINK_SECTION, action, item_id, page, value)


def _conversion(buyers: int, attributed: int) -> str:
    return f" ({round(buyers * 100 / attributed)}%)" if attributed else ""


def _period_row(builder, period: str) -> Rows:
    keys = ("pay", "today", "d7", "d30", "all")
    row1 = [
        cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], builder(k))
        for k in keys[:3]
    ]
    row2 = [
        cb(f"✅ {PERIOD_LABELS[k]}" if k == period else PERIOD_LABELS[k], builder(k))
        for k in keys[3:]
    ]
    return [row1, row2]


def staff_list_panel(
    items: list[tuple[StaffMember, Balances]], *, show_archived: bool, note: str = ""
) -> Rendered:
    lines = ["🤝 Сотрудники и ссылки"]
    if not items:
        lines.append("\nСотрудников пока нет. Нажмите «➕ Добавить сотрудника».")
    for m, b in items:
        badge = STATUS_BADGE.get(m.status, "•")
        rates = f"{fmt_bps(m.rate_shop_bps)}/{fmt_bps(m.rate_games_bps)}"
        lines.append(
            f"{badge} {m.name} ({rates}) · к выплате {fmt_usd(b.available_micros)} · "
            f"холд {fmt_usd(b.pending_micros)}"
        )
    if note:
        lines += ["", note]
    rows: Rows = [
        [cb("➕ Добавить сотрудника", stf("add"), "success")],
        *[
            [
                cb(
                    f"{STATUS_BADGE.get(m.status, '•')} {m.name} · {fmt_usd(b.available_micros)}",
                    stf("card", m.id, value="pay"),
                )
            ]
            for m, b in items
        ],
        [
            cb("⚙️ Курсы и комиссии", stf("fx")),
            cb(
                "🙈 Скрыть архив" if show_archived else "🗄 Показать архив",
                stf("list", value="" if show_archived else "arch"),
            ),
        ],
    ]
    return panel("\n".join(lines), rows)


def _card_lines(report: StaffReport, period: str, note: str) -> list[str]:
    m, b, tr, mon = report.staff, report.balances, report.traffic, report.money
    win = f"{m.window_days} дн." if m.window_days else "пожизненно"
    deduct = "да" if m.deduct_payouts else "нет"
    lines = [
        f"{STATUS_BADGE.get(m.status, '•')} {m.name} · 📅 {PERIOD_LABELS.get(period, period)}",
        f"Ставки: магазин {fmt_bps(m.rate_shop_bps)} · игры {fmt_bps(m.rate_games_bps)}",
        f"Холд: Stars {m.stars_hold_days} дн. · Crypto {m.crypto_hold_hours} ч · "
        f"окно: {win} · вычет игр: {deduct}",
        f"Кабинет (/staff): {'ID ' + str(m.telegram_id) if m.telegram_id else 'не привязан'}",
        "",
        f"👥 Трафик: новых {tr.attributed} · кликов +{tr.clicks_new}/повт.{tr.clicks_returning} · "
        f"сайт {tr.web_visits}",
        f"🛒 Покупателей: {mon.buyers_count}{_conversion(mon.buyers_count, tr.attributed)} · "
        f"оплат {mon.sales_count}",
        f"🛡 Качество: блок бота {tr.blocked} · бан {tr.banned} · мультиакк {tr.linked}",
        "",
        f"💰 Вал: ⭐ {mon.gross_stars} · 💵 ${mon.gross_cents / 100:.2f} · "
        f"чистая {fmt_usd(mon.net_usd_micros)}",
        f"↩️ Возвраты: {fmt_usd(mon.refund_usd_micros)} · выводы игр: {fmt_usd(mon.payout_deduct_micros)}",
        f"📈 Начислено за период: {fmt_usd(mon.commission_micros, signed=True)}",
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
    if note:
        lines += ["", note]
    return lines


def staff_card_panel(
    report: StaffReport, period: str, links_count: int, *, note: str = ""
) -> Rendered:
    m = report.staff
    rows: Rows = [
        *_period_row(lambda p: stf("card", m.id, value=p), period),
        [
            cb(f"🔗 Ссылки ({links_count})", lnk("list", m.id)),
            cb("👥 Клиенты", stf("buyers", m.id, 1)),
        ],
        [
            cb("💵 Выплатить всё", stf("payall", m.id), "success"),
            cb("💵 Сумма ЗП", stf("payask", m.id)),
        ],
        [
            cb("📄 Excel (CSV)", stf("csv", m.id, value=period)),
            cb(f"⚠️ Проверка ({report.pending_reviews})", stf("review", m.id)),
        ],
        [
            cb("⚙️ Настройки", stf("cfg", m.id)),
            cb("➕ Корректировка", stf("adj", m.id)),
        ],
        [cb("⬅️ К списку", stf("list"))],
    ]
    return panel("\n".join(_card_lines(report, period, note)), rows)


def staff_cfg_panel(m: StaffMember, *, note: str = "") -> Rendered:
    toggle_status = "▶️ Активировать" if m.status != "active" else "⏸ На паузу"
    deduct = "Вычет выводов игр: ВКЛ" if m.deduct_payouts else "Вычет выводов игр: ВЫКЛ"
    lines = [
        f"⚙️ Настройки: {m.name}",
        f"Статус: {m.status} · Telegram ID: {m.telegram_id or '—'}",
        f"Магазин: {fmt_bps(m.rate_shop_bps)} · Игры: {fmt_bps(m.rate_games_bps)}",
        f"Холд Stars: {m.stars_hold_days} дн. · Crypto: {m.crypto_hold_hours} ч",
        f"Окно атрибуции: {f'{m.window_days} дн.' if m.window_days else 'пожизненно'}",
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


def links_list_panel(staff: StaffMember, links: list[StaffLink]) -> Rendered:
    lines = [f"🔗 Ссылки сотрудника: {staff.name}"]
    if not links:
        lines.append("\nСсылок пока нет. Создайте первую.")
    for item in links:
        badge = "🟢" if item.active else "⏸"
        title = f" — {item.title}" if item.title else ""
        lines.append(f"{badge} {item.code}{title}")
    rows: Rows = [
        [cb("➕ Новая ссылка", lnk("add", staff.id), "success")],
        *[
            [
                cb(
                    f"{'🟢' if item.active else '⏸'} {item.code}"
                    + (f" · {item.title}" if item.title else ""),
                    lnk("card", item.id, value="all"),
                )
            ]
            for item in links
        ],
        [cb("⬅️ К сотруднику", stf("card", staff.id, value="pay"))],
    ]
    return panel("\n".join(lines), rows)


def link_card_panel(
    staff: StaffMember,
    link: StaffLink,
    report: StaffReport,
    period: str,
    bot_name: str,
    webapp_url: str,
) -> Rendered:
    tr, mon = report.traffic, report.money
    tg_url = bot_link(bot_name, link.code)
    web_url = site_link(webapp_url, link.code)
    app_url = miniapp_link(bot_name, link.code)
    lines = [
        f"🔗 {link.code}" + (f" — {link.title}" if link.title else ""),
        f"Сотрудник: {staff.name} · {'активна' if link.active else 'выключена'}",
        f"📅 Период: {PERIOD_LABELS.get(period, period)}",
        "",
        f"🤖 Бот: {tg_url}",
        *(["🌐 Сайт: " + web_url] if web_url else []),
        *(["🎮 Игра: " + app_url] if app_url else []),
        "",
        f"👥 Новых: {tr.attributed} · кликов +{tr.clicks_new}/повт.{tr.clicks_returning} · сайт {tr.web_visits}",
        f"🛒 Покупателей: {mon.buyers_count}{_conversion(mon.buyers_count, tr.attributed)} · оплат {mon.sales_count}",
        f"💰 Вал: ⭐ {mon.gross_stars} · 💵 ${mon.gross_cents / 100:.2f} · чистая {fmt_usd(mon.net_usd_micros)}",
        f"📈 Начислено ЗП: {fmt_usd(mon.commission_micros, signed=True)}",
    ]
    rows: Rows = [
        *_period_row(lambda p: lnk("card", link.id, value=p), period),
        [cb("⏸ Выключить" if link.active else "▶️ Включить", lnk("toggle", link.id))],
        [cb("⬅️ К ссылкам", lnk("list", staff.id))],
    ]
    return panel("\n".join(lines), rows)


def reviews_panel(staff: StaffMember, rows_data: list[StaffLedger], tz: ZoneInfo) -> Rendered:
    lines = [f"⚠️ Проверка начислений: {staff.name}"]
    if not rows_data:
        lines.append("\nНет спорных начислений.")
    rows: Rows = []
    for entry in rows_data[:10]:
        at = entry.created_at.replace(tzinfo=UTC).astimezone(tz).strftime("%d.%m %H:%M")
        why = FLAG_LABELS.get(entry.review_flag, entry.review_flag)
        kind = EVENT_LABELS.get(entry.event_type, entry.event_type)
        lines.append(
            f"№{entry.id} · {at} · {kind} · клиент {entry.buyer_id} · "
            f"{fmt_usd(entry.commission_usd_micros)} · {why}"
        )
        rows.append(
            [
                cb(
                    f"✅ Одобрить №{entry.id}",
                    stf("revok", staff.id, value=str(entry.id)),
                    "success",
                ),
                cb(
                    f"🚫 Отклонить №{entry.id}",
                    stf("revno", staff.id, value=str(entry.id)),
                    "danger",
                ),
            ]
        )
    rows.append([cb("⬅️ К карточке", stf("card", staff.id, value="pay"))])
    return panel("\n".join(lines), rows)


def buyers_panel(
    staff: StaffMember, buyers: list[AttributedBuyer], page: int, pages: int, tz: ZoneInfo
) -> Rendered:
    lines = [f"👥 Клиенты сотрудника: {staff.name} (стр. {page}/{pages})"]
    if not buyers:
        lines.append("\nПока никого нет.")
    for item in buyers:
        at = item.attributed_at.replace(tzinfo=UTC).astimezone(tz).strftime("%d.%m %H:%M")
        who = f"@{item.username}" if item.username else (item.first_name or str(item.user_id))
        marks = ("🚫" if item.banned else "") + ("🔇" if item.blocked else "")
        lines.append(f"• {who} ({item.user_id}) · {item.link_code} [{item.channel}] · {at} {marks}")
    rows: Rows = []
    if pages > 1:
        rows.append(
            nav_row(
                page,
                pages,
                stf("buyers", staff.id, max(1, page - 1)),
                stf("buyers", staff.id, min(pages, page + 1)),
            )
        )
    rows.append([cb("⬅️ К карточке", stf("card", staff.id, value="pay"))])
    return panel("\n".join(lines), rows)
