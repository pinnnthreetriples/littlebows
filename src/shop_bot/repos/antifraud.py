from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import exists, func, select, tuple_
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.antifraud import UserSignal
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import Payout, StarMove
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.pack_history import DeliveredPack, histories
from shop_bot.repos.stats import refunded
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


MONEY_PACK = (
    Invoice.kind == "game_tries",
    Invoice.status == "delivered",
    Invoice.stars > 0,
    Invoice.item > 0,
    Invoice.discount_pct < 100,
    ~refunded(),
)
TOPUP = (StarMove.kind == "topup", ~exists().where(Invoice.id == StarMove.ref, refunded()))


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

    async def _packs(self, users: Collection[int]) -> dict[int, list[tuple[int, int, int, int]]]:
        stmt = select(
            Invoice.user_id,
            Invoice.id,
            Invoice.stars,
            Invoice.item,
            Invoice.discount_pct,
            func.coalesce(Invoice.delivered_at, Invoice.paid_at, Invoice.created_at),
        ).where(Invoice.user_id.in_(users), *MONEY_PACK)
        delivered = defaultdict(list)
        for uid, inv_id, stars, tries, off, at in await self.session.execute(stmt):
            delivered[uid].append(DeliveredPack(inv_id, stars, tries, off, at))
        return await histories(self.session, delivered, True)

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
        return (await self.activities([user_id]))[user_id]

    async def activities(self, users: Collection[int]) -> dict[int, PlayerActivity]:
        """Use exactly the withdrawal gate's FIFO accounting for a batch of players."""
        if not users:
            return {}
        topups = (
            select(StarMove.user_id, func.sum(StarMove.amount))
            .where(StarMove.user_id.in_(users), *TOPUP)
            .group_by(StarMove.user_id)
        )
        spends = (
            select(StarMove.user_id, func.sum(-StarMove.amount), PAID_WITH_STARS)
            .where(StarMove.user_id.in_(users), StarMove.kind.in_(("spin", "chests")))
            .group_by(StarMove.user_id)
        )
        payouts = (
            select(Payout.user_id, func.sum(Payout.amount))
            .where(Payout.user_id.in_(users), Payout.status != "rejected")
            .group_by(Payout.user_id)
        )
        topup = dict((await self.session.execute(topups)).all())
        spend = {uid: (stars, n) for uid, stars, n in await self.session.execute(spends)}
        played = await self._plays(users)
        withdrawn = dict((await self.session.execute(payouts)).all())
        chests = await self._chests(users)
        packs = await self._packs(users)
        result = {}
        for uid in users:
            stars, spins = spend.get(uid, (0, 0))
            bought, free = played.get(uid, (0, 0))
            history = packs.get(uid, [])
            spent = max(bought + chests[uid] - spins, 0)
            result[uid] = PlayerActivity(
                topup.get(uid, 0),
                tuple((cost, n, off) for cost, n, off, _ in history),
                stars,
                spins,
                bought,
                free,
                withdrawn.get(uid, 0),
                chests[uid],
                _stray([(n, before) for _, n, _, before in history], spent),
            )
        return result

    async def _chests(self, users: Collection[int]) -> dict[int, int]:
        chests = defaultdict(int)
        for table in (NewbieChest, SaleChest):
            paid = (
                select(table.user_id, func.sum(table.paid_bought))
                .where(table.user_id.in_(users))
                .group_by(table.user_id)
            )
            for uid, n in await self.session.execute(paid):
                chests[uid] += n
        return chests

    async def _plays(self, users: Collection[int]) -> dict[int, tuple[int, int]]:
        plays = (
            select(
                GamePlay.user_id,
                func.count().filter(GamePlay.source == "bought"),
                func.count().filter(GamePlay.source.in_(("free", "bonus"))),
            )
            .where(GamePlay.user_id.in_(users))
            .group_by(GamePlay.user_id)
        )
        return {uid: (paid, free) for uid, paid, free in await self.session.execute(plays)}
