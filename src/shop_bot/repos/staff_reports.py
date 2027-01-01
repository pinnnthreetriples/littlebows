"""Read-only analytical queries and lightweight CSV row extraction over `staff_ledger`."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.room import Payout
from shop_bot.db.models.staff import StaffLedger, StaffPayoutPolicy
from shop_bot.db.models.web_chat import WebGuest
from shop_bot.repos.staff_ledger import GAME_GOODS

CSV_LIMIT = 50_000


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
        """goods_kind -> (net_usd_micros, commission_usd_micros); payouts grouped separately."""
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        bucket = case(
            (StaffLedger.event_type == "payout_deduct", "game_payout"),
            else_=StaffLedger.goods_kind,
        )
        stmt = select(
            bucket,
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
        rows = (await self.session.execute(stmt.group_by(bucket))).all()
        return {
            str(k): (int(net), int(comm))
            for k, net, comm in rows
            if k and (int(net) != 0 or int(comm) != 0)
        }

    async def entries_for_csv(
        self, staff_id: int, *, since: datetime | None = None, limit: int = CSV_LIMIT
    ) -> tuple[list[CsvRowData], bool]:
        """Lightweight tuple query with canonical buyer ID and explicit truncation flag."""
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
        stmt = stmt.order_by(StaffLedger.created_at.desc(), StaffLedger.id.desc()).limit(limit + 1)
        rows = [CsvRowData(*r) for r in (await self.session.execute(stmt)).all()]
        return rows[:limit], len(rows) > limit

    async def sent_payouts_for_buyers(self, buyer_ids: list[int]) -> list[Payout]:
        """All sent game payouts for `buyer_ids` in chronological order."""
        when = func.coalesce(Payout.sent_at, Payout.created_at)
        stmt = (
            select(Payout)
            .where(Payout.user_id.in_(buyer_ids), Payout.status == "sent")
            .order_by(when.asc(), Payout.id.asc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def payout_policies_for_payouts(
        self, payout_ids: list[int]
    ) -> dict[int, dict[int, tuple[bool, int]]]:
        """Frozen `(deduct, stars_rate_micros)` per `(payout_id, staff_id)`."""
        if not payout_ids:
            return {}
        stmt = select(
            StaffPayoutPolicy.payout_id,
            StaffPayoutPolicy.staff_id,
            StaffPayoutPolicy.deduct,
            StaffPayoutPolicy.stars_rate_micros,
        ).where(StaffPayoutPolicy.payout_id.in_(payout_ids))
        out: dict[int, dict[int, tuple[bool, int]]] = {}
        for pid, sid, deduct, rate in (await self.session.execute(stmt)).all():
            out.setdefault(int(pid), {})[int(sid)] = (bool(deduct), int(rate))
        return out

    async def payout_rates_by_staff(self, buyer_ids: list[int]) -> dict[int, dict[int, int]]:
        """Earliest frozen `stars_rate_micros` per `(staff_id, payout_id)` for a buyer family."""
        stmt = (
            select(StaffLedger.staff_id, StaffLedger.payout_id, StaffLedger.stars_rate_micros)
            .where(
                StaffLedger.buyer_id.in_(buyer_ids),
                StaffLedger.event_type == "payout_deduct",
                StaffLedger.payout_id.is_not(None),
                StaffLedger.stars_rate_micros > 0,
            )
            .order_by(StaffLedger.id.asc())
        )
        rates: dict[int, dict[int, int]] = {}
        for sid, pid, rate in (await self.session.execute(stmt)).all():
            if pid is not None:
                rates.setdefault(int(sid), {}).setdefault(int(pid), int(rate))
        return rates

    async def game_staff_ids_for_buyers(self, buyer_ids: list[int]) -> list[int]:
        """All staff with a non-rejected unrefunded game sale or payout deduction for buyers."""
        child = aliased(StaffLedger)
        has_refund = exists(
            select(1).where(child.parent_entry_id == StaffLedger.id, child.event_type == "refund")
        )
        live_game_sale = (
            (StaffLedger.event_type == "sale")
            & StaffLedger.goods_kind.in_(GAME_GOODS)
            & (StaffLedger.review_state != "rejected")
            & ~has_refund
        )
        stmt = (
            select(StaffLedger.staff_id)
            .where(
                StaffLedger.buyer_id.in_(buyer_ids),
                or_(live_game_sale, StaffLedger.event_type == "payout_deduct"),
            )
            .distinct()
            .order_by(StaffLedger.staff_id.asc())
        )
        return [int(sid) for sid in (await self.session.scalars(stmt)).all()]

    async def has_flagged_game_deposit(self, staff_id: int, buyer_ids: list[int]) -> bool:
        """True if the buyer family has an unrefunded game deposit still awaiting review."""
        child = aliased(StaffLedger)
        has_refund = exists(
            select(1).where(child.parent_entry_id == StaffLedger.id, child.event_type == "refund")
        )
        stmt = (
            select(StaffLedger.id)
            .where(
                StaffLedger.staff_id == staff_id,
                StaffLedger.buyer_id.in_(buyer_ids),
                StaffLedger.event_type == "sale",
                StaffLedger.goods_kind.in_(GAME_GOODS),
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
                ~has_refund,
            )
            .limit(1)
        )
        return (await self.session.scalar(stmt)) is not None
