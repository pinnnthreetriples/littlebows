"""Who is due which newbie's timed message (services/newbie_pings.py). Times are naive UTC.

Every message is for Telegram accounts made at or after `since` (when the feature first started),
not blocked or banned, who have bought nothing and have not had this message yet; each kind adds
its own condition. The conditions are read from the base as it is now, so a person who played or
paid meanwhile is simply no longer due, and a restart loses nothing."""

from collections.abc import Collection
from datetime import datetime, timedelta

from sqlalchemy import ColumnElement, and_, exists, func, or_, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import PersonalDiscount
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.newbie_pings import GONE, NewbiePing
from shop_bot.db.models.scenarios import NewbieRun
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.db.models.visits import SectionVisit
from shop_bot.repos.stats import PAID

WAIT = timedelta(minutes=5)
BURNS_IN = timedelta(hours=3)
BOUGHT = (*PAID, "refunded")
NO_LUCK, FREE_TRY, LUCK_DISCOUNT, LEFT_TRY, BURNS = (
    "no_luck",
    "free_try",
    "luck_discount",
    "left_try",
    "burns",
)


def _played() -> ColumnElement[bool]:
    return exists().where(GamePlay.user_id == User.id)


def _no_discount() -> ColumnElement[bool]:
    return ~exists().where(PersonalDiscount.user_id == User.id)


def _when(kind: str, now: datetime, again: bool) -> list[ColumnElement[bool]]:
    """What `kind` needs besides what all the messages need. `again`: a message tried again,
    whose discount was given on the first try."""
    ago = now - WAIT
    if again and kind in (NO_LUCK, LUCK_DISCOUNT):
        return [~_played()]
    if kind == NO_LUCK:  # never opened «Зона удачи», 5 minutes after the first /start
        opened = exists().where(SectionVisit.user_id == User.id, SectionVisit.section == "games")
        return [User.created_at <= ago, ~opened, ~_played(), _no_discount()]
    if kind == FREE_TRY:  # opened it 5 minutes ago and has not played
        opened = exists().where(
            SectionVisit.user_id == User.id,
            SectionVisit.section == "games",
            SectionVisit.first_at <= ago,
        )
        return [opened, ~_played()]
    if kind == LUCK_DISCOUNT:  # still has not played 5 minutes after the free try's message
        reminded = exists().where(
            NewbiePing.user_id == User.id,
            NewbiePing.kind == FREE_TRY,
            NewbiePing.status == "done",
            NewbiePing.sent_at <= ago,
        )
        return [reminded, ~_played(), _no_discount()]
    if kind == LEFT_TRY:  # a scenario left halfway 5 minutes ago, tries on the balance
        left = exists().where(
            NewbieRun.user_id == User.id,
            NewbieRun.finished_at.is_(None),
            NewbieRun.last_play_at <= ago,
        )
        recent = exists().where(GamePlay.user_id == User.id, GamePlay.created_at > ago)
        return [left, ~recent, User.bonus_tries + User.game_tries > 0]
    if kind == BURNS:  # the discount, unused, ends within 3 hours
        burning = exists().where(
            PersonalDiscount.user_id == User.id,
            PromoCode.id == PersonalDiscount.promo_id,
            PromoCode.active.is_(True),
            PromoCode.uses == 0,
            PromoCode.expires_at > now,
            PromoCode.expires_at <= now + BURNS_IN,
        )
        return [burning]
    raise ValueError(kind)


class NewbiePingRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def due(
        self,
        kind: str,
        now: datetime,
        since: datetime,
        skip: Collection[int] = (),
        limit: int = 50,
        user_id: int | None = None,
        again: bool = False,
    ) -> list[int]:
        """Who should get `kind` now, those who joined first going first; with `user_id`, whether
        that one person should (the check again right before the message). A purchase is any
        invoice that was paid, refunded or not: the free order of a game prize is none."""
        bought = exists().where(Invoice.user_id == User.id, Invoice.status.in_(BOUGHT))
        had = exists().where(NewbiePing.user_id == User.id, NewbiePing.kind == kind)
        stmt = select(User.id).where(
            User.blocked.is_(False),
            User.banned.is_(False),
            User.created_at >= since,
            User.id.not_in(list(skip)),
            ~bought,
            and_(*_when(kind, now, again)),
        )
        if not again:
            stmt = stmt.where(~had)
        if user_id is not None:
            stmt = stmt.where(User.id == user_id)
        stmt = stmt.order_by(User.created_at, User.id).limit(limit)
        return list((await self.session.scalars(stmt)).all())

    async def claim(self, user_id: int, kind: str, now: datetime) -> NewbiePing | None:
        """The row of `kind` for `user_id`; None when it is there already (sent before)."""
        stmt = insert(NewbiePing).values(user_id=user_id, kind=kind, status="sending", sent_at=now)
        done = await self.session.execute(stmt.on_conflict_do_nothing())
        if getattr(done, "rowcount", 0) != 1:
            return None
        found = select(NewbiePing).where(NewbiePing.user_id == user_id, NewbiePing.kind == kind)
        return await self.session.scalar(found)

    async def give_up(self, user_id: int, kind: str, now: datetime) -> None:
        """The message broke: its row, made now if there is none, says it is never tried again."""
        stmt = insert(NewbiePing).values(user_id=user_id, kind=kind, status="failed", sent_at=now)
        await self.session.execute(
            stmt.on_conflict_do_update(
                index_elements=["user_id", "kind"], set_={"status": "failed"}
            )
        )

    async def get(self, ping_id: int) -> NewbiePing | None:
        return await self.session.get(NewbiePing, ping_id)

    async def shown(self, user_id: int, on_site: bool) -> list[NewbiePing]:
        """The user's messages still in the chat (Telegram's or, `on_site`, the web page's), and
        those sent before their ids were kept, not looked for yet (services/ping_legacy.py)."""
        here = and_(NewbiePing.message_id != GONE, NewbiePing.on_site.is_(on_site))
        legacy = and_(
            NewbiePing.message_id.is_(None),
            NewbiePing.status == "done",
            NewbiePing.on_site.is_(False),
        )
        stmt = select(NewbiePing).where(NewbiePing.user_id == user_id, or_(here, legacy))
        return list((await self.session.scalars(stmt)).all())

    async def retries(self, limit: int) -> list[NewbiePing]:
        """Messages Telegram asked to wait with, the oldest first."""
        stmt = select(NewbiePing).where(NewbiePing.status == "retry").order_by(NewbiePing.id)
        return list((await self.session.scalars(stmt.limit(limit))).all())

    async def counts(self) -> dict[str, dict[str, int]]:
        """kind -> status -> how many."""
        stmt = select(NewbiePing.kind, NewbiePing.status, func.count()).group_by(
            NewbiePing.kind, NewbiePing.status
        )
        found: dict[str, dict[str, int]] = {}
        for kind, status, n in (await self.session.execute(stmt)).all():
            found.setdefault(kind, {})[status] = int(n)
        return found
