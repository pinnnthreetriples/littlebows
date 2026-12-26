from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, case, exists, func, select, tuple_
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import UserSignal
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import BOUGHT, Payout, StarMove, TryKeyMove
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.stats import PAID_AT, refunded
from shop_bot.repos.wallet import PAID_WITH_STARS


@dataclass(frozen=True)
class PlayerActivity:
    """Financial and gameplay summary for withdrawal eligibility and admin risk dossiers."""

    topup_stars: int
    # The packs of tries paid for, oldest first: (stars, tries, the percent that was off).
    packs: tuple[tuple[int, int, int], ...]
    star_spend_stars: int
    star_spin_count: int  # the plays paid with those stars at once
    paid_spins: int
    free_spins: int
    withdrawn_stars: int = 0
    chest_tries: int = 0  # the bought tries paid for the videos of chests
    stray_tries: int = (
        0  # the bought tries, played or paid for videos, that are of none of the packs
    )

    @property
    def deposited_stars(self) -> int:
        return self.topup_stars + sum(stars for stars, *_ in self.packs)

    @property
    def wagered_stars(self) -> int:
        """The stars played or paid for videos. A bought try counts as its price without the discount
        (owner 2026-12-24: the cheaper tries of a big pack never closed the wager of an average win),
        the one it was bought at: the owner may change today's. Pack after pack, so that a later one
        takes nothing from what is played already; and never more tries than were bought."""
        spent = self.paid_spins + self.chest_tries - self.star_spin_count - self.stray_tries
        played, tries = max(spent, 0), 0
        for stars, count, off in self.packs:
            used = min(played, count)
            tries += stars * 100 * used // (count * (100 - off))
            played -= used
        return self.star_spend_stars + tries


@dataclass(frozen=True)
class LinkedSignals:
    """Other accounts matching this player's exact (IP + device) fingerprint pair."""

    same_pair_users: int
    linked_payout_users: int


def _stray(packs: list[tuple[int, int]], spent: int) -> int:
    """How many of the `spent` bought tries are of none of the packs, each (its tries, the tries spent
    before it was there). The packs are spent one after another."""
    end = belong = 0
    for tries, before in packs:
        start = max(end, before)
        used = min(tries, max(spent - start, 0))
        end, belong = start + used, belong + used
    return spent - belong


def _spent_before(user_id: int) -> ColumnElement[int]:
    """The bought tries the player had spent when the invoice was paid, if he had bought some from the
    account by then; else 0. Otherwise he could play those first and pay last: the pack would count
    as played the moment it is paid, and could be taken back whole by a refund."""
    plays = select(func.count(GamePlay.id)).where(
        GamePlay.user_id == user_id, GamePlay.source == BOUGHT, GamePlay.created_at < PAID_AT
    )
    moves = StarMove.user_id == user_id, StarMove.created_at < PAID_AT
    videos = select(func.coalesce(func.sum(-TryKeyMove.amount), 0)).where(
        TryKeyMove.user_id == user_id,
        TryKeyMove.what == BOUGHT,
        TryKeyMove.kind == "video",
        TryKeyMove.created_at < PAID_AT,
    )
    counts = (plays, videos, select(PAID_WITH_STARS).where(*moves))
    played, paid, at_once = (one.correlate(Invoice).scalar_subquery() for one in counts)
    from_account = exists().where(*moves, StarMove.kind == "tries").correlate(Invoice)
    return case((from_account, played + paid - at_once), else_=0)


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

    async def _packs(self, user_id: int) -> list[tuple[int, int, int, int]]:
        """(stars, tries, percent off, `_spent_before`) of every pack of tries paid for with money,
        oldest first, without the refunded ones."""
        columns = Invoice.stars, Invoice.item, Invoice.discount_pct, _spent_before(user_id)
        stmt = select(*columns).where(
            Invoice.user_id == user_id,
            Invoice.kind == "game_tries",
            Invoice.status == "delivered",
            Invoice.stars > 0,
            Invoice.item > 0,
            Invoice.discount_pct < 100,
            ~refunded(),
        )
        packs = (await self.session.execute(stmt.order_by(PAID_AT, Invoice.id))).all()
        return [(stars, tries, off, before) for stars, tries, off, before in packs]

    async def from_account(self, user_id: int) -> tuple[int, int]:
        """(tries, stars) of all the packs the player bought from the account."""
        stmt = select(func.sum(StarMove.ref), func.sum(-StarMove.amount)).where(
            StarMove.user_id == user_id, StarMove.kind == "tries"
        )
        tries, stars = (await self.session.execute(stmt)).one()
        return int(tries or 0), int(stars or 0)

    async def topups_since(
        self, user_ids: Collection[int], since: datetime
    ) -> list[tuple[int, int, datetime]]:
        """(user id, stars, when) of what these players paid in Telegram Stars after `since` for game
        stars and tries, newest first, without the refunded payments."""
        stmt = (
            select(Invoice.user_id, StarsPayment.total_amount, StarsPayment.received_at)
            .join(Invoice, Invoice.id == StarsPayment.invoice_id)
            .where(
                Invoice.user_id.in_(user_ids),
                Invoice.kind.in_(("game_stars", "game_tries")),
                StarsPayment.status == "credited",
                StarsPayment.received_at > since,
            )
            .order_by(StarsPayment.received_at.desc(), StarsPayment.id.desc())
        )
        rows = (await self.session.execute(stmt)).all()
        return [(user_id, stars, at) for user_id, stars, at in rows]

    async def activity(self, user_id: int) -> PlayerActivity:
        """Aggregates deposits (not the refunded ones), spends and spins for `user_id`. A pack bought
        from the account (a row «tries») is neither: its stars were won, and the same ones going
        round would open the way out by themselves (games/tries_for_stars.py)."""
        taken_back = exists().where(Invoice.id == StarMove.ref, refunded())
        topup = await self._scalar_int(
            select(func.coalesce(func.sum(StarMove.amount), 0)).where(
                StarMove.user_id == user_id, StarMove.kind == "topup", ~taken_back
            )
        )
        spend = await self._scalar_int(
            select(func.coalesce(func.sum(-StarMove.amount), 0)).where(
                StarMove.user_id == user_id, StarMove.kind.in_(("spin", "chests"))
            )
        )
        star_spins = await self._scalar_int(
            select(PAID_WITH_STARS).where(StarMove.user_id == user_id)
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
        withdrawn = await self._scalar_int(
            select(func.coalesce(func.sum(Payout.amount), 0)).where(
                Payout.user_id == user_id, Payout.status != "rejected"
            )
        )
        chest_tries = 0
        for table in (NewbieChest, SaleChest):
            paid = select(func.coalesce(func.sum(table.paid_bought), 0))
            chest_tries += await self._scalar_int(paid.where(table.user_id == user_id))
        packs = await self._packs(user_id)
        spent = max(paid_spins + chest_tries - star_spins, 0)
        return PlayerActivity(
            topup_stars=topup,
            packs=tuple((stars, tries, off) for stars, tries, off, _ in packs),
            star_spend_stars=spend,
            star_spin_count=star_spins,
            paid_spins=paid_spins,
            free_spins=free_spins,
            withdrawn_stars=withdrawn,
            chest_tries=chest_tries,
            stray_tries=_stray([(tries, before) for _, tries, _, before in packs], spent),
        )
