"""Withdrawal observations. Use the immutable snapshot when available, reconstruct older
requests from each player's ledgers in chronological order (old timestamps have second precision)."""

from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import BOUGHT, Payout, StarMove, TryKeyMove
from shop_bot.db.models.shop import StarsPayment
from shop_bot.repos.antifraud import MONEY_PACK
from shop_bot.repos.span import Span
from shop_bot.repos.wallet import OUT_KINDS


@dataclass(frozen=True)
class Observation:
    amount: int
    stars: int | None
    tries: int | None
    deposit: int | None


async def _balances(session: AsyncSession, users: set[int]):
    """Replay both wallets. Match multiple debits of the same second in ledger order."""
    stmt = (
        select(StarMove.user_id, StarMove.created_at, StarMove.kind, StarMove.amount)
        .where(StarMove.user_id.in_(users))
        .order_by(StarMove.user_id, StarMove.id)
    )
    totals, out = defaultdict(int), defaultdict(int)
    balances = defaultdict(deque)
    for uid, at, kind, amount in await session.execute(stmt):
        totals[uid] += amount
        if kind in OUT_KINDS:
            out[uid] += amount
        else:
            out[uid] = min(out[uid], totals[uid])
        if kind == "withdraw":
            balances[uid, at, -amount].append(out[uid] if out[uid] >= 0 else None)
    return balances


async def _events(session: AsyncSession, users: set[int]):
    """Deltas to bought tries and deposits at delivery and refund."""
    changes = defaultdict(list)
    moves = select(TryKeyMove.user_id, TryKeyMove.created_at, TryKeyMove.amount).where(
        TryKeyMove.user_id.in_(users), TryKeyMove.what == BOUGHT
    )
    for uid, at, amount in await session.execute(moves):
        changes[uid].append((at, amount, 0))
    delivered = func.coalesce(Invoice.delivered_at, Invoice.paid_at, Invoice.created_at)
    packs = (
        select(Invoice.user_id, delivered, Invoice.stars, StarsPayment.refunded_at)
        .outerjoin(StarsPayment, StarsPayment.charge_id == Invoice.stars_charge_id)
        .where(
            Invoice.user_id.in_(users),
            Invoice.kind == "game_tries",
            Invoice.status == "delivered",
            Invoice.stars > 0,
            Invoice.discount_pct < 100,
        )
    )
    for uid, at, stars, back in await session.execute(packs):
        changes[uid].append((at, None, stars))
        if back:
            changes[uid].append((back, None, -stars))
    added = (
        select(StarMove.user_id, StarMove.created_at, StarMove.amount, StarsPayment.refunded_at)
        .outerjoin(Invoice, Invoice.id == StarMove.ref)
        .outerjoin(StarsPayment, StarsPayment.charge_id == Invoice.stars_charge_id)
        .where(StarMove.user_id.in_(users), StarMove.kind == "topup")
    )
    for uid, at, stars, back in await session.execute(added):
        changes[uid].append((at, None, stars))
        if back:
            changes[uid].append((back, None, -stars))
    return {uid: deque(sorted(rows, key=lambda event: event[0])) for uid, rows in changes.items()}


async def _legacy(session: AsyncSession, users: set[int]) -> dict[int, Observation]:
    if not users:
        return {}
    balances = await _balances(session, users)
    changes = await _events(session, users)
    tries, deposits = defaultdict(int), defaultdict(int)
    result = {}
    # Include rejected rows here solely to consume their matching debits.
    requests = (
        select(Payout).where(Payout.user_id.in_(users)).order_by(Payout.created_at, Payout.id)
    )
    for row in await session.scalars(requests):
        uid = row.user_id
        left = balances[uid, row.created_at, row.amount]
        events = changes.get(uid)
        while events and events[0][0] <= row.created_at:
            _, n, stars = events.popleft()
            if n is not None:
                tries[uid] += n
            deposits[uid] += stars
        count = tries.get(uid)
        result[row.id] = Observation(
            row.amount,
            left.popleft() if left else None,
            count if count is not None and count >= 0 else None,
            deposits.get(uid),
        )
    return result


async def observations(session: AsyncSession, span: Span) -> tuple[list[Observation], int, int]:
    stmt = select(Payout).where(
        Payout.status != "rejected", *span.bounds(Payout.created_at, Payout.user_id)
    )
    rows = (await session.scalars(stmt.execution_options(populate_existing=True))).all()
    if not rows:
        return [], 0, 0
    legacy = await _legacy(session, {r.user_id for r in rows if r.stars_left is None})
    found = [
        Observation(r.amount, r.stars_left, r.tries_left, r.deposited)
        if r.stars_left is not None
        else legacy[r.id]
        for r in rows
    ]
    users = {r.user_id for r in rows}
    return found, len(users), await _repeat(session, users, span.until)


async def _repeat(session: AsyncSession, users: set[int], until: datetime | None) -> int:
    """Players with another money pack or reinvestment after their first valid request."""
    ids = (
        select(func.min(Payout.id))
        .where(Payout.user_id.in_(users), Payout.status != "rejected")
        .group_by(Payout.user_id)
    )
    first = select(Payout.user_id, Payout.created_at, Payout.try_move_id).where(Payout.id.in_(ids))
    starts = {uid: (at, mid) for uid, at, mid in await session.execute(first)}
    moves = select(TryKeyMove.user_id, TryKeyMove.id, TryKeyMove.created_at).where(
        TryKeyMove.user_id.in_(users),
        TryKeyMove.what == BOUGHT,
        (TryKeyMove.kind == "stars")
        | ((TryKeyMove.kind == "buy") & TryKeyMove.ref.in_(select(Invoice.id).where(*MONEY_PACK))),
    )
    if until:
        moves = moves.where(TryKeyMove.created_at < until)
    again = set()
    for uid, mid, at in await session.execute(moves):
        start, last = starts[uid]
        if (last is not None and mid > last) or (last is None and at > start):
            again.add(uid)
    return len(again)
