"""The lists behind the numbers of «📊 Статистика»: games, payments, new users, promo uses and
active users. Each list is filtered exactly like its counter in repos/stats.py, so the counter
and the length of the list always agree."""

from sqlalchemy import Select, and_, case, distinct, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.reels import ReelSpin
from shop_bot.db.models.shop import PromoCode, PromoUse, User
from shop_bot.repos.list_rows import (
    ActiveRow,
    NewUserRow,
    PayInfo,
    PayRow,
    PlayRow,
    PromoUseRow,
    Totals,
    Who,
)
from shop_bot.repos.span import Span
from shop_bot.repos.stats import PAID_AT, kept, refunded

# What the money list holds: revenue (Stars and dollars), refunded Stars (shown, not summed)
# and free "promo" invoices.
IN_LIST = or_(
    and_(*kept(), Invoice.method.in_(("stars", *CRYPTO_METHODS, "promo"))),
    and_(refunded(), Invoice.method == "stars"),
)


def plays_of(stmt: Select, span: Span, free: bool | None, game_id: int | None) -> Select:
    """The plays of the span: free ones, on tries or all, of one game or all."""
    stmt = stmt.select_from(GamePlay).where(*span.bounds(GamePlay.created_at, GamePlay.user_id))
    if free is not None:
        stmt = stmt.where(GamePlay.free.is_(free))
    if game_id is not None:
        stmt = stmt.where(GamePlay.game_id == game_id)
    return stmt


class StatsListRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def plays_totals(self, span: Span, free: bool | None, game_id: int | None) -> Totals:
        stmt = plays_of(
            select(func.count(), func.count(distinct(GamePlay.user_id))), span, free, game_id
        )
        plays, people = (await self.session.execute(stmt)).one()
        return Totals(rows=int(plays), people=int(people))

    async def plays(
        self,
        span: Span,
        free: bool | None,
        game_id: int | None,
        limit: int,
        offset: int,
    ) -> list[PlayRow]:
        stmt = plays_of(
            select(
                GamePlay.user_id,
                User.username,
                User.first_name,
                GamePlay.created_at,
                Game.title,
                GamePlay.free,
                GamePlay.videos_count,
                GamePlay.tries_count,
                GamePlay.prize_title,  # the name as won, not as the prize is named now
                GamePlay.discount_pct,
                case((ReelSpin.kind == "stars", ReelSpin.amount), else_=0),
            ),
            span,
            free,
            game_id,
        )
        stmt = (
            stmt.outerjoin(User, User.id == GamePlay.user_id)
            .outerjoin(Game, Game.id == GamePlay.game_id)
            .outerjoin(ReelSpin, ReelSpin.play_id == GamePlay.id)
            .order_by(GamePlay.created_at.desc(), GamePlay.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [
            PlayRow(
                Who(int(uid), name, first),
                at,
                game,
                bool(free),
                int(vids),
                int(tries),
                prize,
                int(off or 0),
                int(won),
            )
            for uid, name, first, at, game, free, vids, tries, prize, off, won in (
                await self.session.execute(stmt)
            )
        ]

    def _payments(self, stmt: Select, span: Span, kind: str | None) -> Select:
        stmt = stmt.select_from(Invoice).where(IN_LIST, *span.bounds(PAID_AT, Invoice.user_id))
        if kind is not None:
            stmt = stmt.where(Invoice.kind == kind)
        return stmt

    async def payments_totals(self, span: Span, kind: str | None) -> Totals:
        stmt = self._payments(
            select(func.count(), func.count(distinct(Invoice.user_id))), span, kind
        )
        payments, people = (await self.session.execute(stmt)).one()
        return Totals(rows=int(payments), people=int(people))

    async def payments(self, span: Span, kind: str | None, limit: int, offset: int) -> list[PayRow]:
        stmt = self._payments(
            select(
                Invoice.user_id,
                User.username,
                User.first_name,
                PAID_AT,
                Invoice,
                refunded().label("refunded"),
            ),
            span,
            kind,
        )
        stmt = (
            stmt.outerjoin(User, User.id == Invoice.user_id)
            .order_by(PAID_AT.desc(), Invoice.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return [
            PayRow(
                Who(int(uid), name, first),
                at,
                PayInfo(
                    inv.kind, inv.item, inv.method, inv.stars, inv.cents, inv.promo_code, bool(gone)
                ),
            )
            for uid, name, first, at, inv, gone in await self.session.execute(stmt)
        ]

    async def new_users(self, span: Span, limit: int, offset: int) -> list[NewUserRow]:
        stmt = select(User.id, User.username, User.first_name, User.created_at, User.source).where(
            *span.bounds(User.created_at, User.id)
        )
        stmt = stmt.order_by(User.created_at.desc(), User.id.desc()).limit(limit).offset(offset)
        return [
            NewUserRow(Who(int(uid), name, first), at, source)
            for uid, name, first, at, source in await self.session.execute(stmt)
        ]

    async def promo_uses(self, span: Span, limit: int, offset: int) -> list[PromoUseRow]:
        stmt = (
            select(
                PromoUse.user_id, User.username, User.first_name, PromoUse.used_at, PromoCode.code
            )
            .outerjoin(User, User.id == PromoUse.user_id)
            .outerjoin(PromoCode, PromoCode.id == PromoUse.promo_id)
            .where(*span.bounds(PromoUse.used_at, PromoUse.user_id))
        )
        stmt = (
            stmt.order_by(PromoUse.used_at.desc(), PromoUse.id.desc()).limit(limit).offset(offset)
        )
        return [
            PromoUseRow(Who(int(uid), name, first), at, code)
            for uid, name, first, at, code in await self.session.execute(stmt)
        ]

    async def active(self, span: Span, limit: int, offset: int) -> list[ActiveRow]:
        """People who played or paid, the latest first: the same set `active_users` counts."""
        played = select(
            GamePlay.user_id.label("uid"),
            GamePlay.created_at.label("at"),
            literal(1).label("played"),
            literal(0).label("paid"),
        ).where(*span.bounds(GamePlay.created_at, GamePlay.user_id))
        paid = select(Invoice.user_id, PAID_AT, literal(0), literal(1)).where(
            *kept(), *span.bounds(PAID_AT, Invoice.user_id)
        )
        both = union_all(played, paid).subquery()
        newest = func.max(both.c.at)
        stmt = (
            select(
                both.c.uid,
                User.username,
                User.first_name,
                newest,
                func.max(both.c.played),
                func.max(both.c.paid),
            )
            .outerjoin(User, User.id == both.c.uid)
            .group_by(both.c.uid, User.username, User.first_name)
            .order_by(newest.desc(), both.c.uid.desc())
            .limit(limit)
            .offset(offset)
        )
        return [
            ActiveRow(Who(int(uid), name, first), at, bool(played_), bool(paid_))
            for uid, name, first, at, played_, paid_ in await self.session.execute(stmt)
        ]
