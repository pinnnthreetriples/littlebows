from collections.abc import Callable
from datetime import datetime

from sqlalchemy import case, exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import KEY, Payout, RoomSector, RoomSpin, StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.stats import refunded
from shop_bot.repos.try_key_moves import TryKeyMoveRepo

# Moves of the stars that can be taken out, alone: a win (the room's or «Барабаны»'s), a gift for
# days in a row (owner 2026-12-25: every star the games give can be taken out) or a refunded
# withdrawal adds to them, a withdrawal takes from them and never from the stars to play with.
OUT_KINDS = frozenset({"win", "reelwin", "streak", "withdraw", "wd_back"})
# Spent from the stars to play with alone: a play is never paid with the won ones at once. They buy a
# pack of tries («tries», owner 2026-12-26), or are taken out.
PLAY_KINDS = frozenset({"spin"})

# The plays paid from the wallet at once: a row «spin» each. The tries of a row «tries» are not among
# them: they are played later, and which of the bought tries a play spent is not kept.
PAID_WITH_STARS = func.coalesce(func.sum(case((StarMove.kind == "spin", 1), else_=0)), 0)


class WalletRepo:
    """The player's keys and stars of the secret room. Every change of the star balance goes
    through `change`, every change of the keys through `add_keys` and `take_key`: they write its
    ledger row in the same transaction."""

    def __init__(
        self, session: AsyncSession, on_move: Callable[[StarMove], None] | None = None
    ) -> None:
        self.session = session
        self.try_key_moves = TryKeyMoveRepo(session)
        self.on_move = on_move  # told of the ledger rows written (the unit of work's analytics)

    async def _reload(self, user_id: int) -> None:
        user = await self.session.get(User, user_id)
        if user is not None:
            await self.session.refresh(user)  # the row changed behind the loaded object's back

    async def change(
        self,
        user_id: int,
        amount: int,
        kind: str,
        ref: int | None = None,
        *,
        request_id: str | None = None,
        told: bool = True,
    ) -> StarMove | None:
        """Adds `amount` stars (negative: takes them) and writes the ledger row, which is
        returned. A conditional statement, so parallel spends never go below zero: None, and
        nothing is written, when the balance is too small.

        The account follows the kind: OUT_KINDS move the stars that can be taken out; any other
        kind adds stars to play with, or takes those first and the ones to take out after them (a
        pack of tries, a refund); PLAY_KINDS never take the won ones.

        `told` False: `on_move` does not hear of it («Барабаны» tell of a whole visit at once)."""
        total = User.game_stars + amount
        stmt = update(User).where(User.id == user_id)
        if kind in OUT_KINDS:
            out = User.game_stars_out + amount
            if amount < 0:
                stmt = stmt.where(User.game_stars_out >= -amount)
        else:
            # what is left covers the stars to take out, or they shrink to it
            out = case((total < User.game_stars_out, total), else_=User.game_stars_out)
            if kind in PLAY_KINDS and amount < 0:
                stmt = stmt.where(total >= User.game_stars_out)
        if amount < 0:
            stmt = stmt.where(User.game_stars >= -amount)
        result = await self.session.execute(
            stmt.values(game_stars=total, game_stars_out=out).execution_options(
                synchronize_session=False
            )
        )
        if getattr(result, "rowcount", 0) != 1:
            return None
        move = StarMove(user_id=user_id, amount=amount, kind=kind, ref=ref, request_id=request_id)
        self.session.add(move)
        await self.session.flush()
        await self._reload(user_id)
        if told and self.on_move is not None:
            self.on_move(move)
        return move

    async def move_by_request(self, request_id: str) -> StarMove | None:
        return await self.session.scalar(select(StarMove).where(StarMove.request_id == request_id))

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

    async def add_keys(
        self, user_id: int, count: int, *, kind: str, ref: int | None = None
    ) -> None:
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(game_keys=User.game_keys + count)
            .execution_options(synchronize_session=False)
        )
        if getattr(result, "rowcount", 0) == 1:
            await self.try_key_moves.write(user_id, KEY, count, kind, ref)
        await self._reload(user_id)

    async def take_key(
        self, user_id: int, *, kind: str, ref: int | None = None
    ) -> TryKeyMove | None:
        """Spends one key: its ledger row, or None, and nothing is written, when there was none."""
        result = await self.session.execute(
            update(User)
            .where(User.id == user_id, User.game_keys > 0)
            .values(game_keys=User.game_keys - 1)
            .execution_options(synchronize_session=False)
        )
        move = None
        if getattr(result, "rowcount", 0) == 1:
            move = await self.try_key_moves.write(user_id, KEY, -1, kind, ref)
        await self._reload(user_id)
        return move

    async def spin_by_request(self, request_id: str) -> RoomSpin | None:
        stmt = select(RoomSpin).where(RoomSpin.request_id == request_id)
        return await self.session.scalar(stmt)

    async def add_spin(self, spin: RoomSpin) -> RoomSpin:
        self.session.add(spin)
        await self.session.flush()
        return spin

    async def sectors(self) -> list[RoomSector]:
        """The room's star wheel, in the order of its sectors; as it is now, though the session
        may have read it before (reels/terms.py `hold`)."""
        stmt = select(RoomSector).order_by(RoomSector.id)
        stmt = stmt.execution_options(populate_existing=True)
        return list(await self.session.scalars(stmt))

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

    async def off_accounts(self) -> list[tuple[int, int, int]]:
        """The players who have stars only to play with and never bought any: (user id, stars, of them to
        take out). Every star the games give can be taken out (OUT_KINDS), a purchase of tries takes
        from both accounts, and the balances from before that rule were made even (migration
        zq1giftstarsout), so without a «topup» the two are always equal. For a player who has one
        the ledger does not tell what was left of it: he is not looked at."""
        topped = exists().where(StarMove.user_id == User.id, StarMove.kind == "topup")
        stmt = (
            select(User.id, User.game_stars, User.game_stars_out)
            .where(User.game_stars != User.game_stars_out, ~topped)
            .order_by(User.id)
        )
        rows = (await self.session.execute(stmt)).all()
        return [(user_id, stars, out) for user_id, stars, out in rows]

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
        """The stars the player has won: in the room and in «Барабаны»."""
        stmt = select(func.coalesce(func.sum(StarMove.amount), 0)).where(
            StarMove.user_id == user_id, StarMove.kind.in_(("win", "reelwin"))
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

    async def claim_payout(self, payout_id: int, sent_at: datetime, *, held: bool = False) -> bool:
        """Atomically marks a 'new' payout as 'sent'; False if already sent, missing, or stopped by a refund
        (`PayoutListRepo.hold`). `held`: only a stopped one, whose stars had left before the refund came."""
        stopped = Payout.held_at.is_not(None) if held else Payout.held_at.is_(None)
        result = await self.session.execute(
            update(Payout)
            .where(Payout.id == payout_id, Payout.status == "new", stopped)
            .values(status="sent", sent_at=sent_at)
            .execution_options(synchronize_session="fetch")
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


def iso(moment: datetime) -> str:
    return moment.isoformat() + "Z"  # created_at is stored in UTC without a zone
