"""Read-only analytical queries and lightweight CSV row extraction over `staff_ledger`."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.staff import StaffLedger
from shop_bot.db.models.web_chat import WebGuest


@dataclass(frozen=True)
class PeriodMoney:
    sales_count: int = 0
    buyers_count: int = 0
    gross_stars: int = 0
    gross_cents: int = 0
    net_usd_micros: int = 0
    refund_usd_micros: int = 0
    payout_deduct_micros: int = 0
    commission_micros: int = 0
    flagged_commission_micros: int = 0
    adjust_micros: int = 0


@dataclass(frozen=True)
class CsvRowData:
    id: int
    staff_id: int
    link_id: int | None
    buyer_id: int | None
    canonical_buyer_id: int | None
    event_type: str
    invoice_id: int | None
    payout_id: int | None
    parent_entry_id: int | None
    goods_kind: str
    method: str
    gross_stars: int
    gross_cents: int
    fee_bps: int
    rate_bps: int
    stars_rate_micros: int
    net_usd_micros: int
    commission_usd_micros: int
    hold_until: datetime | None
    review_flag: str
    review_state: str
    note: str
    created_at: datetime


def _period_filters(
    staff_id: int,
    link_id: int | None,
    since: datetime | None,
    until: datetime | None,
) -> list:
    base = [
        StaffLedger.staff_id == staff_id,
        StaffLedger.review_state != "rejected",
        StaffLedger.event_type.in_(("sale", "refund", "payout_deduct", "adjust")),
    ]
    if link_id is not None:
        base.append(StaffLedger.link_id == link_id)
    if since is not None:
        base.append(StaffLedger.created_at >= since)
    if until is not None:
        base.append(StaffLedger.created_at < until)
    return base


class StaffReportsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def period_money(
        self,
        *,
        staff_id: int,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> PeriodMoney:
        base = _period_filters(staff_id, link_id, since, until)
        is_sale = StaffLedger.event_type == "sale"
        is_ref = StaffLedger.event_type == "refund"
        is_pay = StaffLedger.event_type == "payout_deduct"
        is_adj = StaffLedger.event_type == "adjust"
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        flagged = (StaffLedger.review_flag != "") & (StaffLedger.review_state == "")
        canon = func.coalesce(WebGuest.merged_into, StaffLedger.buyer_id)
        stmt = (
            select(
                func.coalesce(func.sum(case((is_sale, 1), else_=0)), 0),
                func.count(func.distinct(case((is_sale, canon), else_=None))),
                func.coalesce(func.sum(case((is_sale, StaffLedger.gross_stars), else_=0)), 0),
                func.coalesce(func.sum(case((is_sale, StaffLedger.gross_cents), else_=0)), 0),
                func.coalesce(func.sum(case((~is_adj, StaffLedger.net_usd_micros), else_=0)), 0),
                func.coalesce(func.sum(case((is_ref, -StaffLedger.net_usd_micros), else_=0)), 0),
                func.coalesce(func.sum(case((is_pay, -StaffLedger.net_usd_micros), else_=0)), 0),
                func.coalesce(
                    func.sum(case((cleared & ~is_adj, StaffLedger.commission_usd_micros), else_=0)),
                    0,
                ),
                func.coalesce(
                    func.sum(case((flagged, StaffLedger.commission_usd_micros), else_=0)), 0
                ),
                func.coalesce(
                    func.sum(case((is_adj, StaffLedger.commission_usd_micros), else_=0)), 0
                ),
            )
            .select_from(StaffLedger)
            .outerjoin(WebGuest, WebGuest.id == StaffLedger.buyer_id)
            .where(*base)
        )
        r = (await self.session.execute(stmt)).one()
        return PeriodMoney(*(int(v) for v in r))

    async def by_goods(
        self,
        staff_id: int,
        *,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, tuple[int, int]]:
        """goods_kind -> (net_usd_micros, commission_usd_micros) including game payout deducts."""
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        stmt = select(
            StaffLedger.goods_kind,
            func.coalesce(func.sum(StaffLedger.net_usd_micros), 0),
            func.coalesce(func.sum(StaffLedger.commission_usd_micros), 0),
        ).where(
            StaffLedger.staff_id == staff_id,
            cleared,
            StaffLedger.event_type.in_(("sale", "refund", "payout_deduct")),
        )
        if link_id is not None:
            stmt = stmt.where(StaffLedger.link_id == link_id)
        if since is not None:
            stmt = stmt.where(StaffLedger.created_at >= since)
        if until is not None:
            stmt = stmt.where(StaffLedger.created_at < until)
        rows = (await self.session.execute(stmt.group_by(StaffLedger.goods_kind))).all()
        return {str(k): (int(net), int(comm)) for k, net, comm in rows if k}

    async def entries_for_csv(
        self, staff_id: int, *, since: datetime | None = None, limit: int = 50_000
    ) -> list[CsvRowData]:
        """Lightweight tuple query with canonical buyer ID resolved via WebGuest.merged_into."""
        canon = func.coalesce(WebGuest.merged_into, StaffLedger.buyer_id)
        stmt = (
            select(
                StaffLedger.id,
                StaffLedger.staff_id,
                StaffLedger.link_id,
                StaffLedger.buyer_id,
                canon,
                StaffLedger.event_type,
                StaffLedger.invoice_id,
                StaffLedger.payout_id,
                StaffLedger.parent_entry_id,
                StaffLedger.goods_kind,
                StaffLedger.method,
                StaffLedger.gross_stars,
                StaffLedger.gross_cents,
                StaffLedger.fee_bps,
                StaffLedger.rate_bps,
                StaffLedger.stars_rate_micros,
                StaffLedger.net_usd_micros,
                StaffLedger.commission_usd_micros,
                StaffLedger.hold_until,
                StaffLedger.review_flag,
                StaffLedger.review_state,
                StaffLedger.note,
                StaffLedger.created_at,
            )
            .select_from(StaffLedger)
            .outerjoin(WebGuest, WebGuest.id == StaffLedger.buyer_id)
            .where(StaffLedger.staff_id == staff_id)
        )
        if since is not None:
            stmt = stmt.where(StaffLedger.created_at >= since)
        stmt = stmt.order_by(StaffLedger.created_at.desc(), StaffLedger.id.desc()).limit(limit)
        return [CsvRowData(*r) for r in (await self.session.execute(stmt)).all()]
