import asyncio
from dataclasses import dataclass

from shop_bot.db.models.shop import TopUp
from shop_bot.repos.uow import Uow
from shop_bot.services.pricing import CENTS

UNDERPAY_TOLERANCE = 0.98
# Money that really arrived is always credited, even on an invoice the buyer cancelled.
PAYABLE = ("pending", "expired", "abandoned", "cancelled")
_pay_lock = asyncio.Lock()


@dataclass(frozen=True)
class Credit:
    result: str
    received: int = 0  # cents that landed on an underpaid invoice


async def credit(
    uow: Uow, topup: TopUp, credited_usd: float | None = None, charge_id: str | None = None
) -> Credit:
    """Add a top-up to the balance exactly once. Result: paid, duplicate or underpaid.

    The status flips with one conditional UPDATE and the balance moves only for the caller that
    won it, in the same transaction: the lock covers this process, the UPDATE any other one.
    `charge_id` (a stars payment) is stored in that same transaction.

    Referrers earn on purchases, not here: a top-up alone must never mint extra balance."""
    async with _pay_lock:
        await uow.refresh(topup)
        if topup.status not in PAYABLE:
            return Credit("duplicate")
        # No amount in the provider's answer at all: trust its "paid" for the full invoice.
        amount = topup.amount_cents
        if credited_usd is not None:
            amount = min(amount, round(credited_usd * CENTS))
        if amount < topup.amount_cents * UNDERPAY_TOLERANCE:
            if await uow.topups.claim(topup.id, PAYABLE, status="underpaid"):
                await uow.commit()
                return Credit("underpaid", received=amount)
            return await _lost(uow)
        user = await uow.users.get(topup.user_id)
        if user is None:
            return Credit("duplicate")
        # Keep what actually landed, so notifications and stats show the credited sum.
        values: dict[str, object] = {"status": "paid", "amount_cents": amount}
        if charge_id is not None:
            values["stars_charge_id"] = charge_id
        if not await uow.topups.claim(topup.id, PAYABLE, **values):
            return await _lost(uow)
        await uow.users.add_balance(user.id, amount, kind="topup", topup_id=topup.id)
        await uow.commit()
        return Credit("paid")


async def _lost(uow: Uow) -> Credit:
    """Another process credited the row between our check and our UPDATE: nothing to add."""
    await uow.rollback()
    return Credit("duplicate")
