"""The personal discounts and the discounts won in a game (db/models/discounts.py). Times are
naive UTC."""

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.discounts import PersonalDiscount, WonDiscount
from shop_bot.db.models.shop import PromoCode
from shop_bot.repos.span import others


class DiscountRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def of(self, user_id: int) -> PersonalDiscount | None:
        stmt = select(PersonalDiscount).where(PersonalDiscount.user_id == user_id)
        return await self.session.scalar(stmt)

    async def with_promo(self, user_id: int) -> tuple[PersonalDiscount, PromoCode] | None:
        """The person's discount with its promo code; None when they have none (or the code was
        deleted)."""
        stmt = (
            select(PersonalDiscount, PromoCode)
            .join(PromoCode, PromoCode.id == PersonalDiscount.promo_id)
            .where(PersonalDiscount.user_id == user_id)
        )
        found = (await self.session.execute(stmt)).first()
        return (found[0], found[1]) if found is not None else None

    async def owns_a_code(self, user_id: int) -> bool:
        """A personal promo code of the newbie's kind: an automatic notification's gives one
        too. A code won in a game does not count: it never takes the newbie's offer away."""
        won = select(WonDiscount.promo_id).where(WonDiscount.promo_id.is_not(None))
        stmt = select(PromoCode.id).where(PromoCode.owner_id == user_id, PromoCode.id.not_in(won))
        return await self.session.scalar(stmt.limit(1)) is not None

    async def add(
        self, user_id: int, promo_id: int, reason: str, now: datetime
    ) -> PersonalDiscount | None:
        """The person's discount; None when they already have one (a parallel grant won: the
        unique `user_id` decides, not a check made earlier)."""
        stmt = (
            insert(PersonalDiscount)
            .values(user_id=user_id, promo_id=promo_id, reason=reason, granted_at=now)
            .on_conflict_do_nothing(index_elements=[PersonalDiscount.user_id])
        )
        result = await self.session.execute(stmt)
        if getattr(result, "rowcount", 0) != 1:
            return None
        return await self.of(user_id)

    async def win(self, won: WonDiscount) -> WonDiscount:
        self.session.add(won)
        await self.session.flush()
        return won

    async def won_with_codes(
        self, user_id: int, now: datetime
    ) -> list[tuple[WonDiscount, PromoCode]]:
        """The discounts the person won with their promo codes that have not ended by `now`."""
        stmt = (
            select(WonDiscount, PromoCode)
            .join(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(
                WonDiscount.user_id == user_id,
                PromoCode.owner_id == user_id,
                PromoCode.expires_at > now,
            )
            .order_by(PromoCode.id)
        )
        return [(row[0], row[1]) for row in (await self.session.execute(stmt)).all()]

    async def won_codes(self, user_id: int, now: datetime) -> list[PromoCode]:
        """The promo codes of the discounts the person won that have not ended by `now`."""
        return [promo for _won, promo in await self.won_with_codes(user_id, now)]

    async def won_of_play(self, play_id: int) -> tuple[WonDiscount, PromoCode] | None:
        """The discount the play gave, with its code; None when it gave none."""
        stmt = (
            select(WonDiscount, PromoCode)
            .join(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(WonDiscount.play_id == play_id)
        )
        found = (await self.session.execute(stmt)).first()
        return (found[0], found[1]) if found is not None else None

    async def streak_coupons_for(
        self, user_id: int, at: datetime, min_percent: int
    ) -> tuple[list[tuple[WonDiscount, PromoCode]], list[tuple[WonDiscount, PromoCode]]]:
        """(own, prior) won coupons for a Day-4 streak play created at `at` with `min_percent`:
        `own` are rows created by that exact streak grant (`play_id/game_id` NULL, `won_at == at`);
        `prior` are pre-existing equal/stronger won coupons (`won_at <= at`, `percent >= min_percent`)
        that dedup may have kept instead of issuing a new row. Coupons created after `at` are excluded."""
        base = (
            select(WonDiscount, PromoCode)
            .join(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(WonDiscount.user_id == user_id, PromoCode.owner_id == user_id)
            .order_by(PromoCode.id)
        )
        own = (
            await self.session.execute(
                base.where(
                    WonDiscount.play_id.is_(None),
                    WonDiscount.game_id.is_(None),
                    WonDiscount.won_at == at,
                    WonDiscount.percent == min_percent,
                )
            )
        ).all()
        prior = (
            await self.session.execute(
                base.where(WonDiscount.won_at <= at, PromoCode.percent >= min_percent)
            )
        ).all()
        return ([(r[0], r[1]) for r in own], [(r[0], r[1]) for r in prior])

    async def won_totals(self, without: frozenset[int] = frozenset()) -> dict[int, tuple[int, int]]:
        """Per game id: (discounts won, discounts used by a paid purchase); `without`: whose
        discounts to leave out."""
        used = func.coalesce(func.sum(func.min(PromoCode.uses, 1)), 0)
        stmt = (
            select(WonDiscount.game_id, func.count(), used)
            .outerjoin(PromoCode, PromoCode.id == WonDiscount.promo_id)
            .where(WonDiscount.game_id.is_not(None), *others(WonDiscount.user_id, without))
            .group_by(WonDiscount.game_id)
        )
        rows = (await self.session.execute(stmt)).all()
        return {game: (int(won), int(spent)) for game, won, spent in rows if game is not None}
