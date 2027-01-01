"""Data access for staff members, tracking links, first-touch attributions, and click logs."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import LinkedMember
from shop_bot.db.models.shop import User
from shop_bot.db.models.staff import LinkClick, StaffLink, StaffMember, UserAttribution


@dataclass(frozen=True)
class TrafficCounts:
    clicks_new: int = 0
    clicks_returning: int = 0
    web_visits: int = 0
    attributed: int = 0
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
        result = await self.session.execute(
            update(StaffMember)
            .where(StaffMember.id == staff_id, StaffMember.payout_version == expected)
            .values(payout_version=expected + 1)
            .execution_options(synchronize_session=False)
        )
        return getattr(result, "rowcount", 0) == 1

    async def get_link(self, link_id: int) -> StaffLink | None:
        return await self.session.get(StaffLink, link_id)

    async def link_by_code(self, code: str) -> StaffLink | None:
        stmt = select(StaffLink).where(StaffLink.code == code.lower())
        return await self.session.scalar(stmt)

    async def links_of(self, staff_id: int) -> list[StaffLink]:
        stmt = (
            select(StaffLink)
            .where(StaffLink.staff_id == staff_id)
            .order_by(StaffLink.active.desc(), StaffLink.id.asc())
        )
        return list((await self.session.scalars(stmt)).all())

    async def create_link(self, staff_id: int, code: str, title: str = "") -> StaffLink:
        link = StaffLink(staff_id=staff_id, code=code.lower(), title=title[:64])
        self.session.add(link)
        await self.session.flush()
        return link

    async def attribution(self, user_id: int) -> UserAttribution | None:
        return await self.session.get(UserAttribution, user_id)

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
        result = await self.session.execute(stmt)
        return getattr(result, "rowcount", 0) == 1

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

    async def traffic_counts(
        self,
        *,
        staff_id: int | None = None,
        link_id: int | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> TrafficCounts:
        click_q = select(LinkClick.kind, func.count()).join(
            StaffLink, StaffLink.id == LinkClick.link_id
        )
        attr_q = select(UserAttribution.user_id, User.blocked, User.banned).join(
            User, User.id == UserAttribution.user_id
        )
        if staff_id is not None:
            click_q = click_q.where(StaffLink.staff_id == staff_id)
            attr_q = attr_q.where(UserAttribution.staff_id == staff_id)
        if link_id is not None:
            click_q = click_q.where(LinkClick.link_id == link_id)
            attr_q = attr_q.where(UserAttribution.link_id == link_id)
        if since is not None:
            click_q = click_q.where(LinkClick.created_at >= since)
            attr_q = attr_q.where(UserAttribution.attributed_at >= since)
        if until is not None:
            click_q = click_q.where(LinkClick.created_at < until)
            attr_q = attr_q.where(UserAttribution.attributed_at < until)
        clicks = {
            k: int(n)
            for k, n in (await self.session.execute(click_q.group_by(LinkClick.kind))).all()
        }
        users = (await self.session.execute(attr_q)).all()
        uids = [int(r[0]) for r in users]
        linked_cnt = 0
        if uids:
            linked_q = select(func.count(func.distinct(LinkedMember.user_id))).where(
                LinkedMember.user_id.in_(uids)
            )
            linked_cnt = int(await self.session.scalar(linked_q) or 0)
        return TrafficCounts(
            clicks_new=clicks.get("new", 0),
            clicks_returning=clicks.get("returning", 0),
            web_visits=clicks.get("visit", 0),
            attributed=len(users),
            blocked=sum(1 for r in users if r[1]),
            banned=sum(1 for r in users if r[2]),
            linked=linked_cnt,
        )

    async def recent_buyers(
        self,
        staff_id: int,
        limit: int,
        offset: int,
        *,
        link_id: int | None = None,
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
        rows = (
            await self.session.execute(
                base.order_by(UserAttribution.attributed_at.desc()).limit(limit).offset(offset)
            )
        ).all()
        return total, [
            AttributedBuyer(
                user_id=int(r[0]),
                username=r[1],
                first_name=str(r[2] or ""),
                link_code=str(r[3]),
                channel=str(r[4]),
                attributed_at=r[5],
                blocked=bool(r[6]),
                banned=bool(r[7]),
            )
            for r in rows
        ]
