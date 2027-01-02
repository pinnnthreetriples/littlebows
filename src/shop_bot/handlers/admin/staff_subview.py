"""Sub-views for «🤝 Сотрудники»: links list/card, paginated review queue, and buyer list."""

from datetime import UTC
from zoneinfo import ZoneInfo

from shop_bot.db.models.staff import StaffLedger, StaffLink, StaffMember
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.staff_view import conversion_text, lnk, period_row, stf
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.staff import AttributedBuyer
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.staff.codes import bot_link, miniapp_link, site_link
from shop_bot.services.staff.reports import (
    EVENT_LABELS,
    FLAG_LABELS,
    PERIOD_LABELS,
    StaffReport,
    fmt_usd,
)


def links_list_panel(
    staff: StaffMember, links: list[StaffLink], *, page: int, pages: int
) -> Rendered:
    lines = [f"🔗 Ссылки: {staff.name} (стр. {page}/{pages})"]
    if not links:
        lines.append("\nСсылок пока нет. Создайте первую.")
    for item in links:
        badge = "🟢" if item.active else "⏸"
        lines.append(f"{badge} {item.code}" + (f" — {item.title}" if item.title else ""))
    rows: Rows = [[cb("➕ Новая ссылка", lnk("add", staff.id), "success")]]
    rows += [
        [
            cb(
                f"{'🟢' if i.active else '⏸'} {i.code}" + (f" · {i.title}" if i.title else ""),
                lnk("card", i.id, value="all"),
            )
        ]
        for i in links
    ]
    if pages > 1:
        prev_cb = lnk("list", staff.id, max(1, page - 1))
        next_cb = lnk("list", staff.id, min(pages, page + 1))
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append([cb("⬅️ К сотруднику", stf("card", staff.id, value="pay"))])
    return panel("\n".join(lines), rows)


def link_card_panel(
    staff: StaffMember,
    link: StaffLink,
    report: StaffReport,
    period: str,
    bot_name: str,
    site_base: str,
) -> Rendered:
    tr, mon = report.traffic, report.money
    tg_url = bot_link(bot_name, link.code)
    web_url = site_link(site_base, link.code)
    app_url = miniapp_link(bot_name, link.code)
    conv = conversion_text(tr.cohort_buyers, tr.attributed)
    lines = [
        f"🔗 {link.code}" + (f" — {link.title}" if link.title else ""),
        f"Сотрудник: {staff.name} · {'активна' if link.active else 'выключена'} · "
        f"📅 {PERIOD_LABELS.get(period, period)}",
        "",
        f"🤖 Бот: {tg_url}",
        *(["🌐 Сайт: " + web_url] if web_url else []),
        *(["🎮 Игра: " + app_url] if app_url else []),
        "",
        f"👥 Новых: {tr.attributed} (купили {tr.cohort_buyers}{conv}) · "
        f"кликов +{tr.clicks_new}/повт.{tr.clicks_returning} · сайт {tr.web_visits}",
        f"🛒 Плательщиков за период: {mon.buyers_count} · оплат {mon.sales_count}",
        f"💰 Вал: ⭐ {mon.gross_stars} · 💵 ${mon.gross_cents / 100:.2f} · "
        f"чистая {fmt_usd(mon.net_usd_micros)}",
        f"📈 Начислено ЗП: {fmt_usd(mon.commission_micros, signed=True)}",
    ]
    rows: Rows = [
        *period_row(lambda p: lnk("card", link.id, value=p), period),
        [cb("⏸ Выключить" if link.active else "▶️ Включить", lnk("toggle", link.id))],
        [cb("⬅️ К ссылкам", lnk("list", staff.id))],
    ]
    return panel("\n".join(lines), rows)


def reviews_panel(
    staff: StaffMember,
    rows_data: list[StaffLedger],
    total: int,
    page: int,
    pages: int,
    tz: ZoneInfo,
) -> Rendered:
    lines = [f"⚠️ Проверка начислений: {staff.name} ({total}, стр. {page}/{pages})"]
    if not rows_data:
        lines.append("\nНет спорных начислений.")
    rows: Rows = []
    for entry in rows_data:
        at = entry.created_at.replace(tzinfo=UTC).astimezone(tz).strftime("%d.%m %H:%M")
        why = FLAG_LABELS.get(entry.review_flag, entry.review_flag)
        kind = EVENT_LABELS.get(entry.event_type, entry.event_type)
        lines.append(
            f"№{entry.id} · {at} · {kind} · ID {entry.buyer_id} · "
            f"{fmt_usd(entry.commission_usd_micros)} · {why}"
        )
        rows.append(
            [
                cb(
                    f"✅ Одобрить №{entry.id}",
                    stf("revok", staff.id, page, str(entry.id)),
                    "success",
                ),
                cb(
                    f"🚫 Отклонить №{entry.id}",
                    stf("revno", staff.id, page, str(entry.id)),
                    "danger",
                ),
            ]
        )
    if pages > 1:
        prev_cb = stf("review", staff.id, max(1, page - 1))
        next_cb = stf("review", staff.id, min(pages, page + 1))
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    if any(entry.review_flag == "guest_existing" for entry in rows_data):
        lines.append(
            "\nℹ️ Одобрение «старый клиент с сайта» засчитывает только эту покупку "
            "(с вычетом её игровых выводов), без передачи будущих."
        )
    rows.append([cb("⬅️ К карточке", stf("card", staff.id, value="pay"))])
    return panel("\n".join(lines), rows)


def buyers_panel(
    staff: StaffMember, buyers: list[AttributedBuyer], page: int, pages: int, tz: ZoneInfo
) -> Rendered:
    lines = [f"👥 Клиенты: {staff.name} (стр. {page}/{pages})"]
    if not buyers:
        lines.append("\nПока никого нет.")
    for item in buyers:
        at = item.attributed_at.replace(tzinfo=UTC).astimezone(tz).strftime("%d.%m %H:%M")
        who = f"@{item.username}" if item.username else (item.first_name or str(item.user_id))
        marks = ("🚫" if item.banned else "") + ("🔇" if item.blocked else "")
        lines.append(f"• {who} ({item.user_id}) · {item.link_code} [{item.channel}] · {at} {marks}")
    rows: Rows = []
    if pages > 1:
        prev_cb = stf("buyers", staff.id, max(1, page - 1))
        next_cb = stf("buyers", staff.id, min(pages, page + 1))
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    rows.append([cb("⬅️ К карточке", stf("card", staff.id, value="pay"))])
    return panel("\n".join(lines), rows)
