"""Owner's cash totals. Each stream is aggregated independently, never joined many-to-many."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import case, exists, func, literal, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.db.models.reels import ReelFund, ReelSpin
from shop_bot.db.models.room import Payout, StarMove, TryKeyMove
from shop_bot.db.models.shop import StarsPayment, User
from shop_bot.repos.antifraud import MONEY_PACK, TOPUP
from shop_bot.repos.span import Span, others
from shop_bot.repos.stats import PAID_AT, kept
from shop_bot.repos.withdraw_history import Observation, observations

GAMES = ("game_tries", "game_stars")


@dataclass(frozen=True)
class Revenue:
    stars_in: int = 0
    crypto_in: int = 0
    crypto_cents: int = 0
    video_stars_in: int = 0
    video_crypto_in: int = 0
    video_crypto_cents: int = 0
    recent_stars_21d: int = 0


class FinanceRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def snapshot(self, payout: Payout) -> None:
        """After the debit, before commit. The ledger id orders even same-second purchases."""
        uid = payout.user_id
        packs = select(func.sum(Invoice.stars)).where(Invoice.user_id == uid, *MONEY_PACK)
        topups = select(func.sum(StarMove.amount)).where(StarMove.user_id == uid, *TOPUP)
        last = select(func.max(TryKeyMove.id)).where(TryKeyMove.user_id == uid)
        stmt = select(
            User.game_stars_out,
            User.game_tries,
            packs.scalar_subquery(),
            topups.scalar_subquery(),
            last.scalar_subquery(),
        ).where(User.id == uid)
        stars, tries, paid, added, mid = (await self.session.execute(stmt)).one()
        payout.stars_left, payout.tries_left = stars, tries
        payout.deposited = (paid or 0) + (added or 0)
        payout.try_move_id = mid or 0

    async def candidates(self, least: int, without: frozenset[int]) -> dict[int, int]:
        stmt = select(User.id, User.game_stars_out).where(
            User.game_stars_out >= least, *others(User.id, without)
        )
        return dict((await self.session.execute(stmt)).all())

    async def revenue(self, since: datetime, now: datetime, without: frozenset[int]) -> Revenue:
        game = Invoice.kind.in_(GAMES)
        stars = Invoice.method == "stars"
        crypto = Invoice.method.in_(CRYPTO_METHODS)
        stmt = select(
            func.sum(Invoice.stars).filter(game, stars),
            func.sum(Invoice.stars).filter(game, crypto),
            func.sum(Invoice.cents).filter(game, crypto),
            func.sum(Invoice.stars).filter(~game, stars),
            func.sum(Invoice.stars).filter(~game, crypto),
            func.sum(Invoice.cents).filter(~game, crypto),
            func.sum(Invoice.stars).filter(stars, PAID_AT >= since, PAID_AT < now),
        ).where(*kept(), *others(Invoice.user_id, without))
        return Revenue(*(int(n or 0) for n in (await self.session.execute(stmt)).one()))

    async def liabilities(self, wager: int, without: frozenset[int]) -> tuple[int, int, int]:
        """(sent, pending, maximum). Floor and clamp per player before adding up."""
        zero = literal(0)
        flows = (
            union_all(
                select(
                    Invoice.user_id,
                    Invoice.stars.label("deposit"),
                    zero.label("sent"),
                    zero.label("pending"),
                ).where(*MONEY_PACK),
                select(StarMove.user_id, StarMove.amount, zero, zero).where(*TOPUP),
                select(
                    Payout.user_id,
                    zero,
                    case((Payout.status == "sent", Payout.amount), else_=0),
                    case((Payout.status == "new", Payout.amount), else_=0),
                ).where(Payout.status != "rejected"),
            )
            .subquery()
            .c
        )
        sent = func.sum(flows.sent)
        ceiling = func.max(0, func.sum(flows.deposit) // max(wager, 1) - sent)
        rows = (
            select(
                sent.label("sent"), func.sum(flows.pending).label("pending"), ceiling.label("cap")
            )
            .where(*others(flows.user_id, without))
            .group_by(flows.user_id)
            .subquery()
            .c
        )
        stmt = select(func.sum(rows.sent), func.sum(rows.pending), func.sum(rows.cap))
        sent_total, pending, cap = (await self.session.execute(stmt)).one()
        return int(sent_total or 0), int(pending or 0), int(cap or 0)

    async def early_losses(self, days: int, without: frozenset[int]) -> int:
        """Exposure proxy: each sent payout once if a game payment in its hold window
        was later reversed. Legacy refunds lack a date, so assume the adverse order."""
        at = func.coalesce(Payout.sent_at, Payout.created_at)
        reversed_payment = exists().where(
            Invoice.user_id == Payout.user_id,
            Invoice.kind.in_(GAMES),
            Invoice.method == "stars",
            StarsPayment.charge_id == Invoice.stars_charge_id,
            StarsPayment.status == "refunded",
            (StarsPayment.refunded_at.is_(None)) | (StarsPayment.refunded_at >= at),
            func.julianday(at) >= func.julianday(PAID_AT),
            func.julianday(at) - func.julianday(PAID_AT) < days,
        )
        stmt = select(func.sum(Payout.amount)).where(
            Payout.status == "sent", *others(Payout.user_id, without), reversed_payment
        )
        return int(await self.session.scalar(stmt) or 0)

    async def fund_totals(self, without: frozenset[int]) -> tuple[int, int]:
        """Exclude current admins, including their older spins as players."""
        totals = select(ReelFund.spent, ReelFund.won).where(ReelFund.id == 1)
        paid, prizes = (await self.session.execute(totals)).one()
        if not without:
            return paid, prizes
        # FILTER keeps user_id as the only index choice even before SQLite has statistics.
        mine = ReelSpin.source == "bought", ReelSpin.admin.is_(False)
        stmt = select(
            func.sum(ReelSpin.cost + ReelSpin.returned).filter(*mine),
            func.sum(ReelSpin.amount).filter(*mine, ReelSpin.kind == "stars"),
        ).where(ReelSpin.user_id.in_(without))
        spent, won = (await self.session.execute(stmt)).one()
        return paid - int(spent or 0), prizes - int(won or 0)

    async def withdrawals(self, span: Span) -> tuple[list[Observation], int, int]:
        return await observations(self.session, span)
