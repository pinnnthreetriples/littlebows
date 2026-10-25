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


async def credit(uow: Uow, topup: TopUp, credited_usd: float | None = None) -> Credit:
    """Add a top-up to the balance exactly once. Result: paid, duplicate or underpaid.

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
            topup.status = "underpaid"
            await uow.commit()
            return Credit("underpaid", received=amount)
        user = await uow.users.get(topup.user_id)
        if user is None:
            return Credit("duplicate")
        topup.status = "paid"
        # Keep what actually landed, so notifications and stats show the credited sum.
        topup.amount_cents = amount
        await uow.users.add_balance(user.id, amount)
        await uow.commit()
        return Credit("paid")
