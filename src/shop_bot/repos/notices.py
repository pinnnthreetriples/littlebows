from collections.abc import Collection
from datetime import datetime, timedelta

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.notices import AutoNotice, NoticeSend
from shop_bot.db.models.shop import Order, PromoCode, User
from shop_bot.repos.orders import PAID_STATUSES


def _stop_clauses(stop_on: Collection[str]) -> list:
    """`stop_on` kinds the user has done since joining: any of them and the rule stays silent."""
    done = {
        "order": exists().where(Order.user_id == User.id, Order.status.in_(PAID_STATUSES)),
    }
    return [~clause for kind, clause in done.items() if kind in stop_on]


class NoticeRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def all(self) -> list[AutoNotice]:
        stmt = select(AutoNotice).order_by(AutoNotice.sort, AutoNotice.id)
        return list((await self.session.scalars(stmt)).all())

    async def enabled(self) -> list[AutoNotice]:
        return [n for n in await self.all() if n.enabled]

    async def get(self, notice_id: int) -> AutoNotice | None:
        return await self.session.get(AutoNotice, notice_id)

    async def due_users(
        self, notice: AutoNotice, now: datetime, skip: Collection[int], limit: int
    ) -> list[int]:
        """Users the rule should reach now, those who joined first going first."""
        stmt = select(User.id).where(
            User.blocked.is_(False),
            User.banned.is_(False),
            User.created_at <= now - timedelta(minutes=notice.delay_minutes),
            User.id.not_in(list(skip)),
            ~exists().where(NoticeSend.notice_id == notice.id, NoticeSend.user_id == User.id),
            *_stop_clauses(notice.stop_on),
        )
        if notice.audience == "new" and notice.since is not None:
            stmt = stmt.where(User.created_at >= notice.since)
        if (
            notice.promo_value or 0
        ) > 0:  # one discount per person: who has had theirs gets no code
            stmt = stmt.where(~exists().where(PersonalDiscount.user_id == User.id))
        stmt = stmt.order_by(User.created_at, User.id).limit(limit)
        return list((await self.session.scalars(stmt)).all())

    async def add_send(self, notice_id: int, user_id: int) -> NoticeSend:
        send = NoticeSend(notice_id=notice_id, user_id=user_id)
        self.session.add(send)
        await self.session.flush()
        return send

    async def send(self, send_id: int) -> NoticeSend | None:
        return await self.session.get(NoticeSend, send_id)

    async def send_of(self, notice_id: int, user_id: int) -> NoticeSend | None:
        stmt = select(NoticeSend).where(
            NoticeSend.notice_id == notice_id, NoticeSend.user_id == user_id
        )
        return await self.session.scalar(stmt)

    async def live(self, limit: int) -> list[NoticeSend]:
        """Sends whose timer runs, the longest untouched first."""
        stmt = (
            select(NoticeSend)
            .where(NoticeSend.status == "live")
            .order_by(NoticeSend.touched_at, NoticeSend.id)
            .limit(limit)
        )
        return list((await self.session.scalars(stmt)).all())

    async def near_edges(self, now: datetime, reach: timedelta, limit: int) -> list[NoticeSend]:
        """Running timers that may tick every second: sent or ending within `reach` of now."""
        stmt = (
            select(NoticeSend)
            .where(
                NoticeSend.status == "live",
                or_(NoticeSend.sent_at >= now - reach, NoticeSend.expires_at <= now + reach),
            )
            .order_by(NoticeSend.touched_at, NoticeSend.id)
            .limit(limit)
        )
        return list((await self.session.scalars(stmt)).all())

    async def counts(self, notice_id: int) -> dict[str, int]:
        stmt = (
            select(NoticeSend.status, func.count())
            .where(NoticeSend.notice_id == notice_id)
            .group_by(NoticeSend.status)
        )
        return {status: int(n) for status, n in (await self.session.execute(stmt)).all()}

    async def promo_uses(self, notice_id: int) -> int:
        stmt = (
            select(func.count())
            .select_from(NoticeSend)
            .join(PromoCode, PromoCode.id == NoticeSend.promo_id)
            .where(NoticeSend.notice_id == notice_id, PromoCode.uses > 0)
        )
        return int(await self.session.scalar(stmt) or 0)

    async def promo(self, promo_id: int | None) -> PromoCode | None:
        return None if promo_id is None else await self.session.get(PromoCode, promo_id)
