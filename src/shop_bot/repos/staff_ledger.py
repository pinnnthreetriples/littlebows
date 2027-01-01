"""Single write door and query repository for the append-only `staff_ledger` table."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.staff import StaffLedger

GAME_GOODS = ("game_tries", "game_stars")


@dataclass(frozen=True)
class LedgerSpec:
    staff_id: int
    event_type: str
    idempotency_key: str
    commission_usd_micros: int
    created_at: datetime
    link_id: int | None = None
    buyer_id: int | None = None
    invoice_id: int | None = None
    payout_id: int | None = None
    parent_entry_id: int | None = None
    goods_kind: str = ""
    method: str = ""
    gross_stars: int = 0
    gross_cents: int = 0
    fee_bps: int = 0
    rate_bps: int = 0
    stars_rate_micros: int = 0
    net_usd_micros: int = 0
    hold_until: datetime | None = None
    review_flag: str = ""
    review_state: str = ""
    note: str = ""


@dataclass(frozen=True)
class Balances:
    available_micros: int = 0
    pending_micros: int = 0
    flagged_micros: int = 0
    paid_out_micros: int = 0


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


class StaffLedgerRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def append(self, spec: LedgerSpec) -> StaffLedger | None:
        """Idempotently appends one immutable ledger row; None if `idempotency_key` already exists."""
        stmt = (
            sqlite_insert(StaffLedger)
            .values(
                staff_id=spec.staff_id,
                link_id=spec.link_id,
                buyer_id=spec.buyer_id,
                event_type=spec.event_type,
                idempotency_key=spec.idempotency_key,
                invoice_id=spec.invoice_id,
                payout_id=spec.payout_id,
                parent_entry_id=spec.parent_entry_id,
                goods_kind=spec.goods_kind,
                method=spec.method,
                gross_stars=spec.gross_stars,
                gross_cents=spec.gross_cents,
                fee_bps=spec.fee_bps,
                rate_bps=spec.rate_bps,
                stars_rate_micros=spec.stars_rate_micros,
                net_usd_micros=spec.net_usd_micros,
                commission_usd_micros=spec.commission_usd_micros,
                hold_until=spec.hold_until,
                review_flag=spec.review_flag,
                review_state=spec.review_state,
                note=spec.note[:160],
                created_at=spec.created_at,
            )
            .on_conflict_do_nothing(index_elements=["idempotency_key"])
        )
        result = await self.session.execute(stmt)
        if getattr(result, "rowcount", 0) != 1:
            return None
        return await self.by_key(spec.idempotency_key)

    async def get(self, entry_id: int) -> StaffLedger | None:
        return await self.session.get(StaffLedger, entry_id)

    async def by_key(self, key: str) -> StaffLedger | None:
        return await self.session.scalar(
            select(StaffLedger).where(StaffLedger.idempotency_key == key)
        )

    async def sale_for_invoice(self, invoice_id: int) -> StaffLedger | None:
        stmt = select(StaffLedger).where(
            StaffLedger.invoice_id == invoice_id, StaffLedger.event_type == "sale"
        )
        return await self.session.scalar(stmt)

    async def mark_review_state(self, entry_id: int, state: str) -> bool:
        """Transitions a flagged entry from pending review (`''`) to `'approved'` or `'rejected'`."""
        result = await self.session.execute(
            update(StaffLedger)
            .where(
                StaffLedger.id == entry_id,
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
            )
            .values(review_state=state)
            .execution_options(synchronize_session=False)
        )
        return getattr(result, "rowcount", 0) == 1

    async def flag_guest_sales(self, guest_id: int) -> int:
        """Flags pre-merge guest sales for review when the guest merges into an existing TG user."""
        result = await self.session.execute(
            update(StaffLedger)
            .where(
                StaffLedger.buyer_id == guest_id,
                StaffLedger.event_type == "sale",
                StaffLedger.review_flag == "",
            )
            .values(review_flag="guest_existing")
            .execution_options(synchronize_session=False)
        )
        return int(getattr(result, "rowcount", 0) or 0)

    async def balances(self, staff_id: int, now: datetime) -> Balances:
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        flagged_cond = (StaffLedger.review_flag != "") & (StaffLedger.review_state == "")
        in_hold = cleared & StaffLedger.hold_until.is_not(None) & (StaffLedger.hold_until > now)
        avail = cleared & or_(StaffLedger.hold_until.is_(None), StaffLedger.hold_until <= now)
        paid = StaffLedger.event_type == "salary_payout"
        amt = StaffLedger.commission_usd_micros
        stmt = select(
            func.coalesce(func.sum(case((avail, amt), else_=0)), 0),
            func.coalesce(func.sum(case((in_hold, amt), else_=0)), 0),
            func.coalesce(func.sum(case((flagged_cond, amt), else_=0)), 0),
            func.coalesce(func.sum(case((paid, -amt), else_=0)), 0),
        ).where(StaffLedger.staff_id == staff_id)
        row = (await self.session.execute(stmt)).one()
        return Balances(int(row[0]), int(row[1]), int(row[2]), int(row[3]))

    async def last_payout_at(self, staff_id: int) -> datetime | None:
        stmt = select(func.max(StaffLedger.created_at)).where(
            StaffLedger.staff_id == staff_id, StaffLedger.event_type == "salary_payout"
        )
        return await self.session.scalar(stmt)

    async def buyer_game_headroom(self, staff_id: int, buyer_id: int) -> tuple[int, int]:
        """(remaining net game deposit usd_micros, remaining game commission usd_micros) for cap."""
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        is_game = StaffLedger.goods_kind.in_(GAME_GOODS) | (
            StaffLedger.event_type == "payout_deduct"
        )
        stmt = select(
            func.coalesce(func.sum(StaffLedger.net_usd_micros), 0),
            func.coalesce(func.sum(StaffLedger.commission_usd_micros), 0),
        ).where(
            StaffLedger.staff_id == staff_id,
            StaffLedger.buyer_id == buyer_id,
            cleared,
            is_game,
            StaffLedger.event_type.in_(("sale", "refund", "payout_deduct")),
        )
        row = (await self.session.execute(stmt)).one()
        return max(int(row[0]), 0), max(int(row[1]), 0)

    async def period_money(
        self,
        *,
        staff_id: int,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> PeriodMoney:
        base = [
            StaffLedger.staff_id == staff_id,
            StaffLedger.review_state != "rejected",
            StaffLedger.event_type.in_(("sale", "refund", "payout_deduct")),
        ]
        if link_id is not None:
            base.append(StaffLedger.link_id == link_id)
        if since is not None:
            base.append(StaffLedger.created_at >= since)
        if until is not None:
            base.append(StaffLedger.created_at < until)
        is_sale = StaffLedger.event_type == "sale"
        is_ref = StaffLedger.event_type == "refund"
        is_pay = StaffLedger.event_type == "payout_deduct"
        stmt = select(
            func.coalesce(func.sum(case((is_sale, 1), else_=0)), 0),
            func.count(func.distinct(case((is_sale, StaffLedger.buyer_id), else_=None))),
            func.coalesce(func.sum(case((is_sale, StaffLedger.gross_stars), else_=0)), 0),
            func.coalesce(func.sum(case((is_sale, StaffLedger.gross_cents), else_=0)), 0),
            func.coalesce(func.sum(StaffLedger.net_usd_micros), 0),
            func.coalesce(func.sum(case((is_ref, -StaffLedger.net_usd_micros), else_=0)), 0),
            func.coalesce(func.sum(case((is_pay, -StaffLedger.net_usd_micros), else_=0)), 0),
            func.coalesce(func.sum(StaffLedger.commission_usd_micros), 0),
        ).where(*base)
        r = (await self.session.execute(stmt)).one()
        return PeriodMoney(
            sales_count=int(r[0]),
            buyers_count=int(r[1]),
            gross_stars=int(r[2]),
            gross_cents=int(r[3]),
            net_usd_micros=int(r[4]),
            refund_usd_micros=int(r[5]),
            payout_deduct_micros=int(r[6]),
            commission_micros=int(r[7]),
        )

    async def by_goods(
        self,
        staff_id: int,
        *,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> dict[str, tuple[int, int]]:
        """goods_kind -> (net_usd_micros, commission_usd_micros)."""
        stmt = select(
            StaffLedger.goods_kind,
            func.coalesce(func.sum(StaffLedger.net_usd_micros), 0),
            func.coalesce(func.sum(StaffLedger.commission_usd_micros), 0),
        ).where(
            StaffLedger.staff_id == staff_id,
            StaffLedger.review_state != "rejected",
            StaffLedger.event_type.in_(("sale", "refund")),
        )
        if link_id is not None:
            stmt = stmt.where(StaffLedger.link_id == link_id)
        if since is not None:
            stmt = stmt.where(StaffLedger.created_at >= since)
        if until is not None:
            stmt = stmt.where(StaffLedger.created_at < until)
        rows = (await self.session.execute(stmt.group_by(StaffLedger.goods_kind))).all()
        return {str(k): (int(net), int(comm)) for k, net, comm in rows if k}

    async def pending_reviews(self, staff_id: int, limit: int = 20) -> list[StaffLedger]:
        stmt = (
            select(StaffLedger)
            .where(
                StaffLedger.staff_id == staff_id,
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
            )
            .order_by(StaffLedger.created_at.desc())
            .limit(limit)
        )
        return list((await self.session.scalars(stmt)).all())

    async def entries(
        self,
        staff_id: int,
        *,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
        limit: int | None = None,
    ) -> list[StaffLedger]:
        stmt = select(StaffLedger).where(StaffLedger.staff_id == staff_id)
        if link_id is not None:
            stmt = stmt.where(StaffLedger.link_id == link_id)
        if since is not None:
            stmt = stmt.where(StaffLedger.created_at >= since)
        if until is not None:
            stmt = stmt.where(StaffLedger.created_at < until)
        stmt = stmt.order_by(StaffLedger.created_at.desc(), StaffLedger.id.desc())
        if limit is not None:
            stmt = stmt.limit(limit)
        return list((await self.session.scalars(stmt)).all())
