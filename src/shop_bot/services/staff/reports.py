"""Period reports, formatting, pseudonymized buyer IDs, and formula-safe CSV export."""

import csv
import hashlib
import hmac
import io
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

from shop_bot.db.models.staff import StaffLedger, StaffMember
from shop_bot.repos.staff import TrafficCounts
from shop_bot.repos.staff_ledger import Balances, PeriodMoney
from shop_bot.repos.uow import Uow
from shop_bot.services.staff.accounting import USD_MICROS

PERIOD_LABELS = {
    "pay": "С выплаты",
    "today": "Сегодня",
    "d7": "7 дней",
    "d30": "30 дней",
    "all": "Всё время",
}
EVENT_LABELS = {
    "sale": "Оплата",
    "refund": "Возврат",
    "payout_deduct": "Вывод игр",
    "adjust": "Корректировка",
    "salary_payout": "Выплата ЗП",
    "void": "Отмена проверки",
}
FLAG_LABELS = {
    "self_ref": "самоприглашение",
    "banned": "забанен",
    "linked": "мультиаккаунт",
    "guest_existing": "старый клиент с сайта",
}
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


@dataclass(frozen=True)
class StaffReport:
    staff: StaffMember
    balances: Balances
    traffic: TrafficCounts
    money: PeriodMoney
    by_goods: dict[str, tuple[int, int]]
    pending_reviews: int


def fmt_usd(micros: int, *, signed: bool = False) -> str:
    sign = "-" if micros < 0 else ("+" if signed and micros > 0 else "")
    cents = (abs(micros) + 5_000) // 10_000
    return f"{sign}${cents // 100}.{cents % 100:02d}"


def fmt_bps(bps: int) -> str:
    return f"{bps // 100}%" if bps % 100 == 0 else f"{bps / 100:.2f}%"


def parse_usd_micros(raw: str) -> int | None:
    """Parses «12.50» or «-5,25» into integer micro-dollars; None if malformed."""
    text = raw.strip().replace(",", ".").replace("$", "")
    if not text:
        return None
    sign = -1 if text.startswith("-") else 1
    body = text[1:] if text[0] in "+-" else text
    whole, dot, frac = body.partition(".")
    if not whole.isdigit() or (dot and (not frac.isdigit() or len(frac) > 2)):
        return None
    cents = int(whole) * 100 + int((frac + "00")[:2])
    return sign * cents * 10_000


def parse_pct_bps(raw: str) -> int | None:
    """Parses «50» or «12.5» (0..100) into basis points (0..10_000); None if out of bounds."""
    text = raw.strip().replace(",", ".").rstrip("%")
    if not text:
        return None
    whole, dot, frac = text.partition(".")
    if not whole.isdigit() or (dot and (not frac.isdigit() or len(frac) > 2)):
        return None
    bps = int(whole) * 100 + int((frac + "00")[:2])
    return bps if 0 <= bps <= 10_000 else None


async def period_since(
    uow: Uow, staff_id: int, period: str, now: datetime, tz: ZoneInfo
) -> datetime | None:
    if period == "all":
        return None
    if period == "pay":
        return await uow.staff_ledger.last_payout_at(staff_id)
    days = {"today": 0, "d7": 6, "d30": 29}.get(period, 0)
    day = now.replace(tzinfo=UTC).astimezone(tz).date() - timedelta(days=days)
    return datetime.combine(day, time(), tzinfo=tz).astimezone(UTC).replace(tzinfo=None)


async def build_report(
    uow: Uow,
    staff: StaffMember,
    period: str,
    now: datetime,
    tz: ZoneInfo,
    *,
    link_id: int | None = None,
) -> StaffReport:
    since = await period_since(uow, staff.id, period, now, tz)
    balances = await uow.staff_ledger.balances(staff.id, now)
    traffic = await uow.staff.traffic_counts(staff_id=staff.id, link_id=link_id, since=since)
    money = await uow.staff_ledger.period_money(staff_id=staff.id, link_id=link_id, since=since)
    by_goods = await uow.staff_ledger.by_goods(staff.id, link_id=link_id, since=since)
    reviews = await uow.staff_ledger.pending_reviews(staff.id, limit=50)
    return StaffReport(staff, balances, traffic, money, by_goods, len(reviews))


def safe_cell(value: object) -> str:
    """Neutralizes spreadsheet formula injection for CSV cells."""
    text = str(value)
    return f"'{text}" if text.startswith(FORMULA_PREFIXES) else text


def buyer_alias(secret: str, staff_id: int, buyer_id: int | None) -> str:
    """Per-employee pseudonymous buyer tag so staff see repeat purchases without TG IDs."""
    if buyer_id is None:
        return ""
    msg = f"buyer:{staff_id}:{buyer_id}".encode()
    digest = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()[:6]
    return f"client_{digest}"


def _status_of(entry: StaffLedger, now: datetime) -> str:
    if entry.review_flag and not entry.review_state:
        return f"review:{entry.review_flag}"
    if entry.review_state == "rejected":
        return "rejected"
    if entry.hold_until is not None and entry.hold_until > now:
        return f"hold_until:{entry.hold_until:%Y-%m-%d}"
    return "available"


CSV_HEADER = (
    "Дата",
    "Тип",
    "Ссылка",
    "Клиент",
    "Товар",
    "Метод",
    "Stars",
    "Crypto USD",
    "Чистая USD",
    "Ставка %",
    "Начислено USD",
    "Статус",
    "Комментарий",
)


def _csv_row(
    row: StaffLedger,
    links: dict[int, str],
    now: datetime,
    tz: ZoneInfo,
    *,
    reveal_buyers: bool,
    secret: str,
) -> list[object]:
    at = row.created_at.replace(tzinfo=UTC).astimezone(tz).strftime("%Y-%m-%d %H:%M")
    buyer = (
        str(row.buyer_id or "")
        if reveal_buyers
        else buyer_alias(secret, row.staff_id, row.buyer_id)
    )
    return [
        at,
        EVENT_LABELS.get(row.event_type, row.event_type),
        safe_cell(links.get(row.link_id or 0, "")),
        safe_cell(buyer),
        row.goods_kind,
        row.method,
        row.gross_stars,
        f"{row.gross_cents / 100:.2f}" if row.gross_cents else "",
        f"{row.net_usd_micros / USD_MICROS:.4f}",
        fmt_bps(row.rate_bps) if row.rate_bps else "",
        f"{row.commission_usd_micros / USD_MICROS:.4f}",
        _status_of(row, now),
        safe_cell(row.note),
    ]


def build_csv(
    entries: list[StaffLedger],
    links: dict[int, str],
    now: datetime,
    tz: ZoneInfo,
    *,
    reveal_buyers: bool,
    secret: str,
) -> bytes:
    """Builds a UTF-8-with-BOM CSV statement safe to open directly in Russian Excel."""
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow(CSV_HEADER)
    for row in entries:
        writer.writerow(_csv_row(row, links, now, tz, reveal_buyers=reveal_buyers, secret=secret))
    return ("\ufeff" + buf.getvalue()).encode("utf-8")
