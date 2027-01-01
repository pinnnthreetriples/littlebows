"""Single write door and core ledger queries for the append-only `staff_ledger` table."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, case, exists, func, or_, select, update
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from shop_bot.db.models.staff import StaffLedger, StaffPayoutPolicy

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
class GameDeposit:
    staff_id: int
    link_id: int | None
    created_at: datetime
    net_usd_micros: int
    commission_usd_micros: int
    hold_until: datetime | None


def _balance_cols(now: datetime) -> tuple[ColumnElement[int], ...]:
    cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
    flagged_cond = (StaffLedger.review_flag != "") & (StaffLedger.review_state == "")
    in_hold = cleared & StaffLedger.hold_until.is_not(None) & (StaffLedger.hold_until > now)
    avail = cleared & or_(StaffLedger.hold_until.is_(None), StaffLedger.hold_until <= now)
    paid = StaffLedger.event_type == "salary_payout"
    amt = StaffLedger.commission_usd_micros
    return (
        func.coalesce(func.sum(case((avail, amt), else_=0)), 0),
        func.coalesce(func.sum(case((in_hold, amt), else_=0)), 0),
        func.coalesce(func.sum(case((flagged_cond, amt), else_=0)), 0),
        func.coalesce(func.sum(case((paid, -amt), else_=0)), 0),
    )


class StaffLedgerRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def append(self, spec: LedgerSpec) -> StaffLedger | None:
        """Idempotently appends one immutable ledger row; None if `idempotency_key` exists."""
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
        stmt = (
            select(StaffLedger)
            .where(StaffLedger.invoice_id == invoice_id, StaffLedger.event_type == "sale")
            .execution_options(populate_existing=True)
        )
        return await self.session.scalar(stmt)

    async def mark_review_state(self, entry_id: int, state: str) -> bool:
        """Transitions a flagged entry from pending review (`''`) to `'approved'`/`'rejected'`."""
        result = await self.session.execute(
            update(StaffLedger)
            .where(
                StaffLedger.id == entry_id,
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
            )
            .values(review_state=state)
            .execution_options(synchronize_session="fetch")
        )
        return getattr(result, "rowcount", 0) == 1

    async def flag_unrefunded_sales(self, buyer_id: int, flag: str) -> int:
        """Flags unrefunded clean sales of `buyer_id` for review without touching refunded pairs."""
        child = aliased(StaffLedger)
        has_refund = exists(
            select(1).where(child.parent_entry_id == StaffLedger.id, child.event_type == "refund")
        )
        result = await self.session.execute(
            update(StaffLedger)
            .where(
                StaffLedger.buyer_id == buyer_id,
                StaffLedger.event_type == "sale",
                StaffLedger.review_flag == "",
                ~has_refund,
            )
            .values(review_flag=flag)
            .execution_options(synchronize_session="fetch")
        )
        return int(getattr(result, "rowcount", 0) or 0)

    async def balances(self, staff_id: int, now: datetime) -> Balances:
        stmt = select(*_balance_cols(now)).where(StaffLedger.staff_id == staff_id)
        row = (await self.session.execute(stmt)).one()
        return Balances(int(row[0]), int(row[1]), int(row[2]), int(row[3]))

    async def balances_by_staff(self, staff_ids: list[int], now: datetime) -> dict[int, Balances]:
        if not staff_ids:
            return {}
        stmt = (
            select(StaffLedger.staff_id, *_balance_cols(now))
            .where(StaffLedger.staff_id.in_(staff_ids))
            .group_by(StaffLedger.staff_id)
        )
        return {
            int(r[0]): Balances(int(r[1]), int(r[2]), int(r[3]), int(r[4]))
            for r in (await self.session.execute(stmt)).all()
        }

    async def last_payout_at(self, staff_id: int) -> datetime | None:
        stmt = select(func.max(StaffLedger.created_at)).where(
            StaffLedger.staff_id == staff_id, StaffLedger.event_type == "salary_payout"
        )
        return await self.session.scalar(stmt)

    async def cleared_game_deposits(self, buyer_ids: list[int]) -> list[GameDeposit]:
        """Chronological cleared unrefunded game sales across all staff for a buyer family."""
        child = aliased(StaffLedger)
        has_refund = exists(
            select(1).where(child.parent_entry_id == StaffLedger.id, child.event_type == "refund")
        )
        cleared = or_(StaffLedger.review_flag == "", StaffLedger.review_state == "approved")
        stmt = (
            select(
                StaffLedger.staff_id,
                StaffLedger.link_id,
                StaffLedger.created_at,
                StaffLedger.net_usd_micros,
                StaffLedger.commission_usd_micros,
                StaffLedger.hold_until,
            )
            .where(
                StaffLedger.buyer_id.in_(buyer_ids),
                StaffLedger.event_type == "sale",
                StaffLedger.goods_kind.in_(GAME_GOODS),
                cleared,
                ~has_refund,
            )
            .order_by(StaffLedger.created_at.asc(), StaffLedger.id.asc())
        )
        return [
            GameDeposit(int(r[0]), r[1], r[2], int(r[3]), int(r[4]), r[5])
            for r in (await self.session.execute(stmt)).all()
        ]

    async def record_payout_policy(
        self,
        payout_id: int,
        staff_id: int,
        deduct: bool,
        stars_rate_micros: int,
        created_at: datetime,
    ) -> None:
        """Atomically freezes one (payout_id, staff_id) policy & FX snapshot on first send."""
        stmt = (
            sqlite_insert(StaffPayoutPolicy)
            .values(
                payout_id=payout_id,
                staff_id=staff_id,
                deduct=deduct,
                stars_rate_micros=stars_rate_micros,
                created_at=created_at,
            )
            .on_conflict_do_nothing(index_elements=["payout_id", "staff_id"])
        )
        await self.session.execute(stmt)

    async def payout_deduct_buckets(
        self, staff_id: int, buyer_ids: list[int], now: datetime
    ) -> dict[tuple[int | None, datetime | None], tuple[int, int]]:
        """Current `(net, comm)` sums by `(link_id, hold_until_or_None)` bucket."""
        stmt = (
            select(
                StaffLedger.link_id,
                StaffLedger.hold_until,
                func.coalesce(func.sum(StaffLedger.net_usd_micros), 0),
                func.coalesce(func.sum(StaffLedger.commission_usd_micros), 0),
            )
            .where(
                StaffLedger.staff_id == staff_id,
                StaffLedger.buyer_id.in_(buyer_ids),
                StaffLedger.event_type == "payout_deduct",
            )
            .group_by(StaffLedger.link_id, StaffLedger.hold_until)
        )
        buckets: dict[tuple[int | None, datetime | None], tuple[int, int]] = {}
        for link_id, h_until, net, comm in (await self.session.execute(stmt)).all():
            hold = h_until if (h_until is not None and h_until > now) else None
            key = (int(link_id) if link_id is not None else None, hold)
            prev_n, prev_c = buckets.get(key, (0, 0))
            buckets[key] = (prev_n + int(net), prev_c + int(comm))
        return {k: v for k, v in buckets.items() if v != (0, 0)}

    async def pending_reviews_count(self, staff_id: int) -> int:
        stmt = (
            select(func.count())
            .select_from(StaffLedger)
            .where(
                StaffLedger.staff_id == staff_id,
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
            )
        )
        return int(await self.session.scalar(stmt) or 0)

    async def pending_reviews(
        self, staff_id: int, limit: int = 8, offset: int = 0
    ) -> list[StaffLedger]:
        stmt = (
            select(StaffLedger)
            .where(
                StaffLedger.staff_id == staff_id,
                StaffLedger.review_flag != "",
                StaffLedger.review_state == "",
            )
            .order_by(StaffLedger.created_at.desc(), StaffLedger.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.scalars(stmt)).all())
