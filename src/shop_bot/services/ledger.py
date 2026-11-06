from datetime import UTC, datetime, tzinfo

from shop_bot.repos.ledger import LedgerRow
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import mark, t
from shop_bot.services.notify import METHOD_LABELS
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd

NOTE_MAX = 200
CLIENT_ADMIN_LABEL = mark("Корректировка")
KIND_LABELS = {
    "topup": mark("Пополнение"),
    "purchase": mark("Покупка"),
    "refund": mark("Возврат"),
    "referral": mark("Реферальный бонус"),
    "admin": "Админ",
    "other": mark("Прочее"),
    "debt": mark("Погашение долга"),
    "stars_refund": mark("Возврат оплаты звёздами"),
    "copier": mark("Копирование канала"),
    "copier_refund": mark("Возврат за копирование"),
    "game": mark("Игра"),
}
REFERRAL_TAKEN_BACK = mark("Возврат реферального бонуса")


def signed(cents: int) -> str:
    return f"+{usd(cents)}" if cents >= 0 else usd(cents)


def local(moment: datetime, tz: tzinfo) -> datetime:
    """Journal times are stored in UTC; screens show the bot's timezone."""
    return moment.replace(tzinfo=UTC).astimezone(tz)


def _admin_name(row: LedgerRow) -> str:
    if row.admin_username:
        return f"@{row.admin_username}"
    return f"id {row.op.admin_id}" if row.op.admin_id else ""


def _what(row: LedgerRow, admin_view: bool) -> str:
    tr = _as_is if admin_view else t
    op = row.op
    if op.kind == "admin":
        if not admin_view:
            return t(CLIENT_ADMIN_LABEL)
        who = f"Админ {_admin_name(row)}".strip()
        return f"{who}: «{op.note}»" if op.note else who
    if op.kind == "other":
        return op.note or tr(KIND_LABELS["other"])
    label = tr(KIND_LABELS[op.kind])
    if op.kind == "referral" and op.delta_cents < 0:
        label = tr(REFERRAL_TAKEN_BACK)
    parts = [label]
    if op.topup_id:
        method = METHOD_LABELS.get(row.topup_method or "", row.topup_method)
        parts.append(f"{tr(method)} №{op.topup_id}" if method else f"№{op.topup_id}")
    if op.order_id:
        parts.append(tr(mark("заказ №{id}"), id=op.order_id))
    if op.kind in ("copier", "copier_refund") and op.note:
        parts.append(op.note)
    return " · ".join(parts)


def _as_is(text: str, /, **values: object) -> str:
    """The admin's journal is Russian whatever language the admin reads the shop in."""
    return text.format(**values) if values else text


def op_line(row: LedgerRow, tz: tzinfo, admin_view: bool) -> str:
    op = row.op
    when = f"{local(op.created_at, tz):%d.%m %H:%M}"
    what = _what(row, admin_view)
    return f"{when}  {signed(op.delta_cents)}  {what}  → {usd(op.balance_after_cents)}"


def reconciliation(balance: int, journal: int) -> str:
    if balance == journal:
        return "✅ Сверка: журнал сходится с балансом"
    return (
        f"⚠️ Расхождение {signed(balance - journal)}: баланс {usd(balance)}, журнал {usd(journal)}"
    )


async def pager(
    uow: Uow, user_id: int, page_no: int, per_page: int
) -> tuple[int, int, list[LedgerRow]]:
    """(page number clamped into range, pages, rows of that page), newest first."""
    pages = page_count(await uow.ledger.count(user_id), per_page)
    number = min(max(page_no, 1), pages)
    return number, pages, await uow.ledger.page(user_id, per_page, (number - 1) * per_page)
