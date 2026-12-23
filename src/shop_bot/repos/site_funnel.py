"""The numbers of «🌐 Сайт» (handlers/admin/stats_site.py): who opened the web version, came in,
played there, went to Telegram and paid. One query a number, each over a span of time
(repos/span.py), so the screen of any period costs a handful of small queries.

A site account is a guest (`web_guests`, also once moved into a Telegram account: `merged_into`)
or a Telegram user who signed in on the site (`web_access.last_login_at`). Its payments count from
the moment it came to the site: a guest's `created_at`, a Telegram user's `web_access.created_at`."""

from sqlalchemy import Select, and_, case, distinct, func, not_, select, union_all, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.web_chat import SiteOpens, WebAccess, WebGuest
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, Money, kept
from shop_bot.services.identity import GUEST_MAX, GUEST_MIN

# When a guest moved to Telegram; the guests moved before that was kept count by the day they came.
MOVED_AT = func.coalesce(WebGuest.merged_at, WebGuest.created_at)
# The last sign-in; only rows that have one are asked (the column is nullable).
LOGIN_AT = func.coalesce(WebAccess.last_login_at, WebAccess.created_at)


def site_accounts() -> Select:
    """Every site account with the moment it came to the site (an account may be listed twice)."""
    moved = select(WebGuest.merged_into.label("uid"), WebGuest.created_at.label("since")).where(
        WebGuest.merged_into.is_not(None)
    )
    guests = select(WebGuest.id, WebGuest.created_at).where(WebGuest.merged_into.is_(None))
    signed = select(WebAccess.user_id, WebAccess.created_at).where(
        WebAccess.last_login_at.is_not(None)
    )
    both = union_all(moved, guests, signed).subquery()
    return select(both.c.uid, func.min(both.c.since).label("since")).group_by(both.c.uid)


class SiteFunnelRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _count(self, stmt: Select) -> int:
        return int(await self.session.scalar(stmt) or 0)

    async def add_open(self, day: str) -> None:
        """One more browser opened the site on this shop day."""
        stmt = insert(SiteOpens).values(day=day, visitors=1)
        stmt = stmt.on_conflict_do_update(
            index_elements=[SiteOpens.day], set_={"visitors": SiteOpens.visitors + 1}
        )
        await self.session.execute(stmt)

    async def opens(self, first_day: str) -> int:
        """Browsers that opened the site from this shop day on, each counted once a day."""
        stmt = select(func.sum(SiteOpens.visitors)).where(SiteOpens.day >= first_day)
        return await self._count(stmt)

    async def guests(self, span: Span) -> int:
        """«Начать» pressed: guests made in the span, moved to Telegram since or not."""
        stmt = select(func.count()).select_from(WebGuest)
        now_is = func.coalesce(WebGuest.merged_into, WebGuest.id)
        return await self._count(stmt.where(*span.bounds(WebGuest.created_at, now_is)))

    async def signed_in(self, span: Span) -> int:
        """Telegram users who signed in on the site (a code or the bot's link) in the span. Only
        the last sign-in is kept, so a span that runs until now counts all who signed in in it."""
        guest = and_(WebAccess.user_id >= GUEST_MIN, WebAccess.user_id < GUEST_MAX)
        stmt = select(func.count()).select_from(WebAccess).where(not_(guest))
        signed = WebAccess.last_login_at.is_not(None)
        return await self._count(stmt.where(signed, *span.bounds(LOGIN_AT, WebAccess.user_id)))

    async def players(self, span: Span) -> int:
        """People who played on the site in the span."""
        stmt = select(func.count(distinct(GamePlay.user_id))).where(GamePlay.site.is_(True))
        return await self._count(stmt.where(*span.bounds(GamePlay.created_at, GamePlay.user_id)))

    async def mark_played(self, play_id: int) -> None:
        """The play was made on the site."""
        await self.session.execute(update(GamePlay).where(GamePlay.id == play_id).values(site=True))

    async def to_telegram(self, span: Span) -> int:
        """Telegram accounts that took a guest of the site in the span."""
        stmt = select(func.count(distinct(WebGuest.merged_into))).where(
            WebGuest.merged_into.is_not(None), *span.bounds(MOVED_AT, WebGuest.merged_into)
        )
        return await self._count(stmt)

    async def buyers(self, span: Span) -> tuple[int, Money]:
        """(people, what they paid) of the site accounts' payments in the span, made since they
        came to the site: Stars and dollars as in the revenue, refunds left out."""
        accounts = site_accounts().subquery()
        stmt = (
            select(
                func.count(distinct(Invoice.user_id)),
                func.sum(case((Invoice.method == "stars", Invoice.stars), else_=0)),
                func.sum(case((Invoice.method.in_(CRYPTO_METHODS), Invoice.cents), else_=0)),
            )
            .join(accounts, accounts.c.uid == Invoice.user_id)
            .where(
                *kept(),
                Invoice.method.in_(("stars", *CRYPTO_METHODS)),
                PAID_AT >= accounts.c.since,
                *span.bounds(PAID_AT, Invoice.user_id),
            )
        )
        people, stars, cents = (await self.session.execute(stmt)).one()
        return int(people), Money(int(stars or 0), int(cents or 0))
