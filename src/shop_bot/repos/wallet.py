from collections.abc import Callable
from datetime import datetime

from sqlalchemy import case, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.play_stats import GameKey
from shop_bot.db.models.room import Payout, RoomSector, RoomSpin, StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.log import note
from shop_bot.repos.stats import refunded

# Moves of the stars that can be taken out, alone: a win or a refunded withdrawal adds to them,
# a withdrawal takes from them and never from the stars to play with.
OUT_KINDS = frozenset({"win", "withdraw", "wd_back"})


class WalletRepo:
    """The player's keys and stars of the secret room. Every change of the star balance goes
    through `change`, which writes its ledger row in the same transaction."""

    def __init__(
        self, session: AsyncSession, on_move: Callable[[StarMove], None] | None = None
    ) -> None:
        self.session = session
        self.on_move = on_move  # told of every ledger row written (the unit of work's analytics)

    async def _reload(self, user_id: int) -> None:
        user = await self.session.get(User, user_id)
        if user is not None:
            await self.session.refresh(user)  # the row changed behind the loaded object's back

    async def change(
        self, user_id: int, amount: int, kind: str, ref: int | None = None
    ) -> StarMove | None:
        """Adds `amount` stars (negative: takes them) and writes the ledger row, which is
        returned. A conditional statement, so parallel spends never go below zero: None, and
        nothing is written, when the balance is too small.

        The account follows the kind: OUT_KINDS move the stars that can be taken out; any other
        kind adds stars to play with, or spends those first and the ones to take out after them."""
        total = User.game_stars + amount
        stmt = update(User).where(User.id == user_id)
        if kind in OUT_KINDS:
            out = User.game_stars_out + amount
            if amount < 0:
                stmt = stmt.where(User.game_stars_out >= -amount)
        else:
            # what is left covers the stars to take out, or they shrink to it
            out = case((total < User.game_stars_out, total), else_=User.game_stars_out)
        if amount < 0:
            stmt = stmt.where(User.game_stars >= -amount)
        result = await self.session.execute(
            stmt.values(game_stars=total, game_stars_out=out).execution_options(
                synchronize_session=False
            )
        )
        if getattr(result, "rowcount", 0) != 1:
            return None
        move = StarMove(user_id=user_id, amount=amount, kind=kind, ref=ref)
        self.session.add(move)
        await self.session.flush()
        await self._reload(user_id)
        if self.on_move is not None:
            self.on_move(move)
        return move

    async def clawback(self, user_id: int, amount: int, ref: int) -> tuple[int, int]:
        """Takes back up to `amount` game stars on a refund: (taken, shortfall).

        Caller holds the player's writer lock (video_starter.lock)."""
        if amount <= 0:
            return 0, 0
        user = await self.session.get(User, user_id, populate_existing=True)
        if user is None:
            return 0, amount
        taken = min(max(user.game_stars, 0), amount)
        if taken <= 0:
            return 0, amount
        if await self.change(user_id, -taken, "refund", ref) is None:
            return 0, amount
        return taken, amount - taken

    async def add_keys(self, user_id: int, count: int, play_id: int | None = None) -> None:
        """`play_id`: the play whose videos were sold for them, kept with each key; None: the daily
        streak gave them (services/games/streak.py)."""
        self.session.add_all(GameKey(user_id=user_id, play_id=play_id) for _ in range(count))
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(game_keys=User.game_keys + count)
            .execution_options(synchronize_session=False)
        )
        await self._reload(user_id)

    async def take_key(self, user_id: int) -> bool:
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id, User.game_keys > 0)
            .values(game_keys=User.game_keys - 1)
            .execution_options(synchronize_session=False)
        )
        await self._reload(user_id)
        return getattr(result, "rowcount", 0) == 1

    async def spin_by_request(self, request_id: str) -> RoomSpin | None:
        stmt = select(RoomSpin).where(RoomSpin.request_id == request_id)
        return await self.session.scalar(stmt)

    async def add_spin(self, spin: RoomSpin) -> RoomSpin:
        self.session.add(spin)
        await self.session.flush()
        return spin

    async def sectors(self) -> list[RoomSector]:
        """The room's star wheel, in the order of its sectors."""
        return list(await self.session.scalars(select(RoomSector).order_by(RoomSector.id)))

    async def set_sectors(self, values: list[tuple[int, int]]) -> None:
        """Makes the wheel exactly `values` (stars, weight) with ids 1..N: the rows there are
        rewritten, rows past N are deleted, new ones added. Flushes; the caller commits."""
        rows = await self.sectors()
        for place, (stars, weight) in enumerate(values, start=1):
            if place <= len(rows):
                rows[place - 1].stars, rows[place - 1].weight = stars, weight
            else:
                self.session.add(RoomSector(id=place, stars=stars, weight=weight))
        for row in rows[len(values) :]:
            await self.session.delete(row)
        note(self.session, "sectors", data={"sectors": [list(pair) for pair in values]})
        await self.session.flush()

    async def spin_wins_since(
        self, since: datetime, limit: int
    ) -> list[tuple[str, int, int, datetime]]:
        """The latest room spins since `since` (UTC) that paid stars, newest first: (first name,
        stars, id, created_at). Read through the index on `created_at`."""
        stmt = (
            select(User.first_name, RoomSpin.stars, RoomSpin.id, RoomSpin.created_at)
            .join(User, User.id == RoomSpin.user_id)
            .where(RoomSpin.created_at >= since, RoomSpin.stars > 0)
            .order_by(RoomSpin.created_at.desc(), RoomSpin.id.desc())
            .limit(limit)
        )
        return [
            (str(name), int(stars), int(spin), at)
            for name, stars, spin, at in (await self.session.execute(stmt)).all()
        ]

    async def history(self, user_id: int, before: int | None, limit: int) -> list[StarMove]:
        """The player's moves older than the move `before` (None: all of them), newest first."""
        stmt = select(StarMove).where(StarMove.user_id == user_id)
        if before is not None:
            stmt = stmt.where(StarMove.id < before)
        return list(await self.session.scalars(stmt.order_by(StarMove.id.desc()).limit(limit)))

    async def off_ledger(self) -> list[tuple[int, int, int]]:
        """The players whose balance is not the sum of their moves: (user id, balance, sum)."""
        moves = (
            select(StarMove.user_id, func.sum(StarMove.amount).label("total"))
            .group_by(StarMove.user_id)
            .subquery()
        )
        total = func.coalesce(moves.c.total, 0)
        stmt = (
            select(User.id, User.game_stars, total)
            .outerjoin(moves, moves.c.user_id == User.id)
            .where(User.game_stars != total)
            .order_by(User.id)
        )
        rows = (await self.session.execute(stmt)).all()
        return [(user_id, stars, int(moved)) for user_id, stars, moved in rows]

    async def paid_total(self, user_id: int) -> int:
        """The Stars the player really paid in all: delivered invoices of any kind (stars, tries,
        videos), paid with money; won stars, promo codes and refunded payments do not count."""
        stmt = select(func.coalesce(func.sum(Invoice.stars), 0)).where(
            Invoice.user_id == user_id,
            Invoice.status == "delivered",
            Invoice.method.in_(("stars", "cryptobot")),
            ~refunded(),
        )
        return int(await self.session.scalar(stmt) or 0)

    async def won_total(self, user_id: int) -> int:
        stmt = select(func.coalesce(func.sum(StarMove.amount), 0)).where(
            StarMove.user_id == user_id, StarMove.kind == "win"
        )
        return int(await self.session.scalar(stmt) or 0)

    async def payout_by_request(self, request_id: str) -> Payout | None:
        return await self.session.scalar(select(Payout).where(Payout.request_id == request_id))

    async def add_payout(self, user_id: int, amount: int, request_id: str) -> Payout:
        payout = Payout(user_id=user_id, amount=amount, request_id=request_id, status="new")
        self.session.add(payout)
        await self.session.flush()
        return payout

    async def payout(self, payout_id: int) -> Payout | None:
        return await self.session.get(Payout, payout_id)

    async def claim_payout(self, payout_id: int, sent_at: datetime) -> bool:
        """Atomically marks a 'new' payout as 'sent'; False if already sent or missing."""
        result = await self.session.execute(
            update(Payout)
            .where(Payout.id == payout_id, Payout.status == "new")
            .values(status="sent", sent_at=sent_at)
            .execution_options(synchronize_session=False)
        )
        return getattr(result, "rowcount", 0) == 1

    async def reject_payout(
        self, payout_id: int, rejected_at: datetime, *, refund: bool
    ) -> Payout | None:
        """Atomically marks a 'new' payout as 'rejected'; returns the payout or None if handled.
        When `refund` is True, credits `payout.amount` back to `game_stars_out` in the same tx."""
        payout = await self.payout(payout_id)
        if payout is None or payout.status != "new":
            return None
        result = await self.session.execute(
            update(Payout)
            .where(Payout.id == payout_id, Payout.status == "new")
            .values(
                status="rejected",
                sent_at=rejected_at,
                notified_at=None if refund else rejected_at,  # no stars back: nothing to tell
            )
            .execution_options(synchronize_session=False)
        )
        if getattr(result, "rowcount", 0) != 1:
            return None
        if refund and payout.amount > 0:
            await self.change(payout.user_id, payout.amount, "wd_back", payout.id)
        await self.session.refresh(payout)
        return payout

    async def untold_refunds(self, since: datetime) -> list[int]:
        """The payouts returned since `since` whose player may not know it yet, oldest first."""
        stmt = select(Payout.id).where(
            Payout.status == "rejected", Payout.notified_at.is_(None), Payout.sent_at >= since
        )
        return list(await self.session.scalars(stmt.order_by(Payout.id)))

    async def payouts(
        self, status: str, limit: int, offset: int = 0
    ) -> list[tuple[Payout, str, str]]:
        """The payouts in `status`, newest first, with the player's first name and username."""
        stmt = (
            select(Payout, User.first_name, func.coalesce(User.username, ""))
            .join(User, User.id == Payout.user_id)
            .where(Payout.status == status)
            .order_by(Payout.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return [
            (p, str(name), str(nick)) for p, name, nick in (await self.session.execute(stmt)).all()
        ]

    async def payouts_count(self, status: str) -> int:
        stmt = select(func.count()).select_from(Payout).where(Payout.status == status)
        return int(await self.session.scalar(stmt) or 0)

    async def payouts_waiting(self) -> int:
        return await self.payouts_count("new")

    async def withdraw_ready(
        self, started_before: datetime, least: int, limit: int
    ) -> list[tuple[int, str | None]]:
        """Players whose window began before `started_before` (so its days are over), who have at
        least `least` stars to take out and were not told yet: (user id, language), not
        blocked, not banned."""
        stmt = (
            select(User.id, User.lang)
            .where(
                User.withdraw_started_at <= started_before,
                User.game_stars_out >= least,
                User.withdraw_notified.is_(False),
                User.blocked.is_(False),
                User.banned.is_(False),
            )
            .order_by(User.id)
            .limit(limit)
        )
        return [(row.id, row.lang) for row in (await self.session.execute(stmt)).all()]

    async def mark_withdraw_notified(self, user_id: int, notified: bool = True) -> None:
        await self.session.execute(
            update(User).where(User.id == user_id).values(withdraw_notified=notified)
        )


def iso(moment: datetime) -> str:
    return moment.isoformat() + "Z"  # created_at is stored in UTC without a zone
