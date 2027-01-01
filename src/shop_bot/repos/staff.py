"""Data access for staff members, tracking links, first-touch attributions, and click logs."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, exists, func, select, update
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import LinkedGroup, LinkedMember
from shop_bot.db.models.shop import User
from shop_bot.db.models.staff import LinkClick, StaffLedger, StaffLink, StaffMember, UserAttribution
from shop_bot.db.models.web_chat import WebGuest
from shop_bot.repos.linked import DIFFERENT


@dataclass(frozen=True)
class TrafficCounts:
    clicks_new: int = 0
    clicks_returning: int = 0
    web_visits: int = 0
    attributed: int = 0
    cohort_buyers: int = 0
    blocked: int = 0
    banned: int = 0
    linked: int = 0


@dataclass(frozen=True)
class AttributedBuyer:
    user_id: int
    username: str | None
    first_name: str
    link_code: str
    channel: str
    attributed_at: datetime
    blocked: bool
    banned: bool


def _date_bounds(col, since: datetime | None, until: datetime | None) -> list:
    return [*([] if since is None else [col >= since]), *([] if until is None else [col < until])]


def _linked_exists():
    return exists(
        select(1)
        .select_from(LinkedMember)
        .join(LinkedGroup, LinkedGroup.id == LinkedMember.group_id)
        .where(
            LinkedMember.user_id == UserAttribution.user_id,
            LinkedGroup.verdict != DIFFERENT,
        )
    )


def _cohort_buyers_subquery(staff_id: int | None, link_id: int | None = None):
    stmt = (
        select(
            StaffLedger.staff_id.label("staff_id"),
            func.coalesce(WebGuest.merged_into, StaffLedger.buyer_id).label("buyer_id"),
        )
        .select_from(StaffLedger)
        .outerjoin(WebGuest, WebGuest.id == StaffLedger.buyer_id)
        .where(StaffLedger.event_type == "sale", StaffLedger.review_state != "rejected")
    )
    if staff_id is not None:
        stmt = stmt.where(StaffLedger.staff_id == staff_id)
    if link_id is not None:
        stmt = stmt.where(StaffLedger.link_id == link_id)
    return stmt.distinct().subquery()


def _traffic_queries(
    staff_id: int | None, link_id: int | None, since: datetime | None, until: datetime | None
):
    click_q = select(LinkClick.kind, func.count()).join(
        StaffLink, StaffLink.id == LinkClick.link_id
    )
    buyers = _cohort_buyers_subquery(staff_id, link_id)
    attr_q = (
        select(
            func.count(),
            func.coalesce(func.sum(case((buyers.c.buyer_id.is_not(None), 1), else_=0)), 0),
            func.coalesce(func.sum(case((User.blocked.is_(True), 1), else_=0)), 0),
            func.coalesce(func.sum(case((User.banned.is_(True), 1), else_=0)), 0),
            func.coalesce(func.sum(case((_linked_exists(), 1), else_=0)), 0),
        )
        .select_from(UserAttribution)
        .join(User, User.id == UserAttribution.user_id)
        .outerjoin(
            buyers,
            (buyers.c.staff_id == UserAttribution.staff_id)
            & (buyers.c.buyer_id == UserAttribution.user_id),
        )
    )
    click_conds = [
        *([] if staff_id is None else [StaffLink.staff_id == staff_id]),
        *([] if link_id is None else [LinkClick.link_id == link_id]),
        *_date_bounds(LinkClick.created_at, since, until),
    ]
    attr_conds = [
        *([] if staff_id is None else [UserAttribution.staff_id == staff_id]),
        *([] if link_id is None else [UserAttribution.link_id == link_id]),
        *_date_bounds(UserAttribution.attributed_at, since, until),
    ]
    if click_conds:
        click_q = click_q.where(*click_conds)
    if attr_conds:
        attr_q = attr_q.where(*attr_conds)
    return click_q.group_by(LinkClick.kind), attr_q


class StaffRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, staff_id: int) -> StaffMember | None:
        return await self.session.get(StaffMember, staff_id)

    async def by_telegram(self, telegram_id: int) -> StaffMember | None:
        stmt = select(StaffMember).where(StaffMember.telegram_id == telegram_id)
        return await self.session.scalar(stmt)

    async def all(self, *, include_archived: bool = False) -> list[StaffMember]:
        stmt = select(StaffMember).order_by(StaffMember.id.asc())
        if not include_archived:
            stmt = stmt.where(StaffMember.status != "archived")
        return list((await self.session.scalars(stmt)).all())

    async def create(
        self,
        name: str,
        *,
        rate_shop_bps: int = 0,
        rate_games_bps: int = 0,
        telegram_id: int | None = None,
    ) -> StaffMember:
        member = StaffMember(
            name=name[:64],
            telegram_id=telegram_id,
            rate_shop_bps=rate_shop_bps,
            rate_games_bps=rate_games_bps,
        )
        self.session.add(member)
        await self.session.flush()
        return member

    async def bump_payout_version(self, staff_id: int, expected: int) -> bool:
        """Atomically claims the employee's payout lock for one salary payout."""
        stmt = (
            update(StaffMember)
            .where(StaffMember.id == staff_id, StaffMember.payout_version == expected)
            .values(payout_version=expected + 1)
            .execution_options(synchronize_session=False)
        )
        return getattr(await self.session.execute(stmt), "rowcount", 0) == 1

    async def get_link(self, link_id: int) -> StaffLink | None:
        return await self.session.get(StaffLink, link_id)

    async def link_by_code(self, code: str) -> StaffLink | None:
        return await self.session.scalar(select(StaffLink).where(StaffLink.code == code.lower()))

    async def links_of(self, staff_id: int) -> list[StaffLink]:
        q = select(StaffLink).where(StaffLink.staff_id == staff_id)
        q = q.order_by(StaffLink.active.desc(), StaffLink.id.asc())
        return list((await self.session.scalars(q)).all())

    async def create_link(self, staff_id: int, code: str, title: str = "") -> StaffLink:
        link = StaffLink(staff_id=staff_id, code=code.lower(), title=title[:64])
        self.session.add(link)
        await self.session.flush()
        return link

    async def attribution(self, user_id: int) -> UserAttribution | None:
        q = select(UserAttribution).where(UserAttribution.user_id == user_id)
        return await self.session.scalar(q.execution_options(populate_existing=True))

    async def attribute_if_absent(
        self,
        user_id: int,
        staff_id: int,
        link_id: int,
        channel: str,
        attributed_at: datetime,
        expires_at: datetime | None,
    ) -> bool:
        """First-touch insert: does nothing if the user is already attributed."""
        stmt = (
            sqlite_insert(UserAttribution)
            .values(
                user_id=user_id,
                staff_id=staff_id,
                link_id=link_id,
                channel=channel,
                attributed_at=attributed_at,
                expires_at=expires_at,
            )
            .on_conflict_do_nothing(index_elements=["user_id"])
        )
        return getattr(await self.session.execute(stmt), "rowcount", 0) == 1

    async def record_click(
        self,
        link_id: int,
        channel: str,
        kind: str,
        created_at: datetime,
        visitor_hash: str | None = None,
    ) -> None:
        self.session.add(
            LinkClick(
                link_id=link_id,
                channel=channel,
                kind=kind,
                visitor_hash=visitor_hash,
                created_at=created_at,
            )
        )

    async def record_dedup_click(
        self, link_id: int, channel: str, kind: str, created_at: datetime, dedup_key: str
    ) -> bool:
        """Atomically records a click once per `dedup_key` inside the caller's transaction."""
        stmt = (
            sqlite_insert(LinkClick)
            .values(
                link_id=link_id,
                channel=channel,
                kind=kind,
                dedup_key=dedup_key,
                created_at=created_at,
            )
            .on_conflict_do_nothing(index_elements=["dedup_key"])
        )
        return getattr(await self.session.execute(stmt), "rowcount", 0) == 1

    async def buyer_family_ids(self, user_id: int) -> tuple[int, list[int]]:
        """Returns (canonical_id, all_ids) linking a TG user with any web guests merged into it."""
        guest = await self.session.get(WebGuest, user_id)
        canonical = int(guest.merged_into) if guest and guest.merged_into is not None else user_id
        merged = (
            await self.session.scalars(select(WebGuest.id).where(WebGuest.merged_into == canonical))
        ).all()
        return canonical, sorted({canonical, user_id, *(int(g) for g in merged)})

    async def traffic_counts(
        self,
        *,
        staff_id: int | None = None,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> TrafficCounts:
        click_q, attr_q = _traffic_queries(staff_id, link_id, since, until)
        clicks = {k: int(n) for k, n in (await self.session.execute(click_q)).all()}
        r = (await self.session.execute(attr_q)).one()
        return TrafficCounts(
            clicks.get("new", 0),
            clicks.get("returning", 0),
            clicks.get("visit", 0),
            *(int(v or 0) for v in r),
        )

    async def recent_buyers(
        self, staff_id: int, limit: int, offset: int, *, link_id: int | None = None
    ) -> tuple[int, list[AttributedBuyer]]:
        base = (
            select(
                UserAttribution.user_id,
                User.username,
                User.first_name,
                StaffLink.code,
                UserAttribution.channel,
                UserAttribution.attributed_at,
                User.blocked,
                User.banned,
            )
            .join(User, User.id == UserAttribution.user_id)
            .join(StaffLink, StaffLink.id == UserAttribution.link_id)
            .where(UserAttribution.staff_id == staff_id)
        )
        if link_id is not None:
            base = base.where(UserAttribution.link_id == link_id)
        total = int(
            await self.session.scalar(select(func.count()).select_from(base.subquery())) or 0
        )
        q = base.order_by(UserAttribution.attributed_at.desc(), UserAttribution.user_id.desc())
        rows = (await self.session.execute(q.limit(limit).offset(offset))).all()
        return total, [
            AttributedBuyer(
                int(r[0]), r[1], str(r[2] or ""), str(r[3]), str(r[4]), r[5], bool(r[6]), bool(r[7])
            )
            for r in rows
        ]
