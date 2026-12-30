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
    stray_tries: int = 0  # the bought tries spent that are of none of the packs (`_stray`)

    @property
    def deposited_stars(self) -> int:
        return self.topup_stars + sum(stars for stars, *_ in self.packs)

    @property
    def wagered_stars(self) -> int:
        """The stars actually paid and played (or paid for videos). Each bought try counts strictly
        as the Stars paid for its pack (`stars * used // count`), never inflated by pack discounts,
        pack after pack so a later one takes nothing from what was played already, and never more
        tries than were bought."""
        spent = self.paid_spins + self.chest_tries - self.star_spin_count - self.stray_tries
        played, tries = max(spent, 0), 0
        for stars, count, _off in self.packs:
            used = min(played, count)
            tries += stars * used // count
            played -= used
        return self.star_spend_stars + tries

    def tries_for(self, need: int, unit_price: int) -> int:
        """Exact bought tries still to play to add at least `need` wagered Stars: walks the
        remaining unplayed tries of already-bought packs first, then new tries at `unit_price`."""
        if need <= 0:
            return 0
        spent = max(self.paid_spins + self.chest_tries - self.star_spin_count - self.stray_tries, 0)
        played, tries, left = spent, 0, need
        for stars, count, _off in self.packs:
            used = min(played, count)
            played -= used
            rem = count - used
            if rem <= 0 or stars <= 0:
                continue
            base = stars * used // count
            full_gain = stars - base
            if full_gain < left:
                tries += rem
                left -= full_gain
                continue
            return tries + (-(-((base + left) * count) // stars) - used)
        return tries + -(-left // max(unit_price, 1))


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


def _buy_move_id(user_id: int) -> ColumnElement[int]:
    """Primary key of the TryKeyMove row that delivered this invoice's tries, if any."""
    cond = (
        TryKeyMove.user_id == user_id,
        TryKeyMove.what == BOUGHT,
        TryKeyMove.kind == "buy",
        TryKeyMove.ref == Invoice.id,
    )
    return select(func.min(TryKeyMove.id)).where(*cond).correlate(Invoice).scalar_subquery()


def _spent_before(user_id: int) -> ColumnElement[int]:
    """Bought tries spent before this invoice's tries were actually delivered: anchors to the
    delivery TryKeyMove (`id < buy_id`) when present so plays between payment and delivery never
    count toward the pack, falling back to `coalesce(delivered_at, PAID_AT)` for legacy rows."""
    buy_id, delivered_at = _buy_move_id(user_id), func.coalesce(Invoice.delivered_at, PAID_AT)
    bought_move = (TryKeyMove.user_id == user_id, TryKeyMove.what == BOUGHT)
    has_move = exists().where(
        *bought_move, TryKeyMove.kind == "play", TryKeyMove.ref == GamePlay.id
    )
    bought_play = (
        GamePlay.user_id == user_id,
        GamePlay.source == BOUGHT,
        GamePlay.created_at < delivered_at,
    )
    queries = (
        select(func.coalesce(func.sum(-TryKeyMove.amount), 0)).where(
            *bought_move, TryKeyMove.kind.in_(("play", "video")), TryKeyMove.id < buy_id
        ),
        select(func.count(GamePlay.id)).where(*bought_play, ~has_move),
        select(func.count(GamePlay.id)).where(*bought_play),
        select(func.coalesce(func.sum(-TryKeyMove.amount), 0)).where(
            *bought_move, TryKeyMove.kind == "video", TryKeyMove.created_at < delivered_at
        ),
        select(PAID_WITH_STARS).where(
            StarMove.user_id == user_id, StarMove.created_at < delivered_at
        ),
    )
    ledger, unledgered, plays, videos, at_once = (
        q.correlate(Invoice).scalar_subquery() for q in queries
    )
    return case(
        (buy_id.is_not(None), ledger + unledgered - at_once), else_=plays + videos - at_once
    )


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
        delivered_at = func.coalesce(Invoice.delivered_at, PAID_AT)
        order = (delivered_at, _buy_move_id(user_id), Invoice.id)
        packs = (await self.session.execute(stmt.order_by(*order))).all()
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
