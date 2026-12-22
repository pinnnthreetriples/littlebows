from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import exists, func, select, tuple_
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import UserSignal
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.repos.stats import refunded


@dataclass(frozen=True)
class PlayerActivity:
    """Financial and gameplay summary for withdrawal eligibility and admin risk dossiers."""

    topup_stars: int
    bought_tries_stars: int
    star_spend_stars: int
    star_spin_count: int
    paid_spins: int
    free_spins: int
    payouts: tuple[int, ...] = ()  # the stars of each payout that was not rejected

    @property
    def withdrawn_stars(self) -> int:
        return sum(self.payouts)

    @property
    def deposited_stars(self) -> int:
        return self.topup_stars + self.bought_tries_stars

    def wagered_stars(self, spin_price: int) -> int:
        # Cap try-based wagering by actually bought tries so re-won bought tries never inflate it.
        try_spins = max(self.paid_spins - self.star_spin_count, 0)
        try_spend = min(self.bought_tries_stars, try_spins * max(spin_price, 0))
        return self.star_spend_stars + try_spend


@dataclass(frozen=True)
class LinkedSignals:
    """Other accounts matching this player's exact (IP + device) fingerprint pair."""

    same_pair_users: int
    linked_payout_users: int


class AntifraudRepo:
    """Stores hashed client signals and aggregates activity for withdrawal fraud checks."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def record_signal(
        self, user_id: int, ip_hash: str, ua_hash: str, seen_at: datetime
    ) -> None:
        """Upserts one (user, ip_hash, ua_hash) pair, refreshing `seen_at`."""
        stmt = sqlite_insert(UserSignal).values(
            user_id=user_id, ip_hash=ip_hash, ua_hash=ua_hash, seen_at=seen_at
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["user_id", "ip_hash", "ua_hash"],
            set_={"seen_at": seen_at},
        )
        await self.session.execute(stmt)

    async def linked_signals(self, user_id: int) -> LinkedSignals:
        """Counts other users matching BOTH ip_hash and ua_hash (reduces mobile CGNAT/UA noise),
        and how many of those linked users have already requested a payout."""
        mine = [
            (ip, ua)
            for ip, ua in (
                await self.session.execute(
                    select(UserSignal.ip_hash, UserSignal.ua_hash).where(
                        UserSignal.user_id == user_id
                    )
                )
            ).all()
            if ip and ua
        ]
        if not mine:
            return LinkedSignals(0, 0)
        others = list(
            await self.session.scalars(
                select(func.distinct(UserSignal.user_id)).where(
                    tuple_(UserSignal.ip_hash, UserSignal.ua_hash).in_(mine),
                    UserSignal.user_id != user_id,
                )
            )
        )
        if not others:
            return LinkedSignals(0, 0)
        with_payouts = await self._scalar_int(
            select(func.count(func.distinct(Payout.user_id))).where(Payout.user_id.in_(others))
        )
        return LinkedSignals(len(others), with_payouts)

    async def _scalar_int(self, stmt) -> int:
        return int(await self.session.scalar(stmt) or 0)

    async def activity(self, user_id: int) -> PlayerActivity:
        """Aggregates deposits (not the refunded ones), spends and spins for `user_id`."""
        taken_back = exists().where(Invoice.id == StarMove.ref, refunded())
        topup = await self._scalar_int(
            select(func.coalesce(func.sum(StarMove.amount), 0)).where(
                StarMove.user_id == user_id, StarMove.kind == "topup", ~taken_back
            )
        )
        bought_tries = await self._scalar_int(
            select(func.coalesce(func.sum(Invoice.stars), 0)).where(
                Invoice.user_id == user_id,
                Invoice.kind == "game_tries",
                Invoice.status == "delivered",
                ~refunded(),
            )
        )
        spend = await self._scalar_int(
            select(func.coalesce(func.sum(-StarMove.amount), 0)).where(
                StarMove.user_id == user_id, StarMove.kind.in_(("spin", "chests"))
            )
        )
        star_spins = await self._scalar_int(
            select(func.count(StarMove.id)).where(
                StarMove.user_id == user_id, StarMove.kind == "spin"
            )
        )
        paid_spins = await self._scalar_int(
            select(func.count(GamePlay.id)).where(
                GamePlay.user_id == user_id, GamePlay.source == "bought"
            )
        )
        free_spins = await self._scalar_int(
            select(func.count(GamePlay.id)).where(
                GamePlay.user_id == user_id, GamePlay.source.in_(("free", "bonus"))
            )
        )
        payouts = await self.session.scalars(
            select(Payout.amount).where(Payout.user_id == user_id, Payout.status != "rejected")
        )
        return PlayerActivity(
            topup_stars=topup,
            bought_tries_stars=bought_tries,
            star_spend_stars=spend,
            star_spin_count=star_spins,
            paid_spins=paid_spins,
            free_spins=free_spins,
            payouts=tuple(payouts),
        )
