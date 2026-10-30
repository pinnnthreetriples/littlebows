"""What a channel copy costs: the charge at launch and the refund of a launch that did nothing.

Money moves only through UserRepo.add_balance. A task remembers what it was charged
(`charged_cents`) and how much came back (`refunded_cents`), so a refund happens once however
often it is asked for, and a task resumed after a restart is never charged again.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from shop_bot.config import Settings
from shop_bot.db.models.copier import CopierTask
from shop_bot.repos.uow import Uow
from shop_bot.repos.users import InsufficientFunds
from shop_bot.services.pricing import usd

PRICE_KEY = "copier_price_cents"


@dataclass(frozen=True)
class Bill:
    price_cents: int  # what this user pays for a launch: 0 for admins and while the price is 0
    balance_cents: int

    @property
    def short(self) -> bool:
        return self.balance_cents < self.price_cents


async def quote(uow: Uow, config: Settings, user_id: int) -> Bill:
    price = 0 if user_id in config.admin_ids else max(0, await uow.settings.get_int(PRICE_KEY))
    user = await uow.users.get(user_id)
    return Bill(price, user.balance_cents if user else 0)


async def create_charged(uow: Uow, user_id: int, price_cents: int, **fields: Any) -> CopierTask:
    """Creates the task and debits its price in one transaction; the caller commits.
    Raises InsufficientFunds (nothing is kept) when the balance is short."""
    task = await uow.copier.create(user_id, charged_cents=price_cents, **fields)
    if price_cents > 0:
        try:
            await uow.users.add_balance(
                user_id, -price_cents, kind="copier", note=f"задача №{task.id}"
            )
        except InsufficientFunds:
            await uow.rollback()
            raise
    return task


async def refund(uow: Uow, task_id: int) -> int:
    """Gives the charge of an unused task back, once. Returns the cents returned (0: nothing
    was charged or it was returned already). The caller commits."""
    claimed = await uow.copier.claim_refund(task_id)
    if claimed is None:
        return 0
    user_id, cents = claimed
    await uow.users.add_balance(user_id, cents, kind="copier_refund", note=f"задача №{task_id}")
    return cents


def refund_line(cents: int) -> str:
    return f"\n\n💰 {usd(cents)} возвращены на баланс." if cents else ""


def short_text(bill: Bill) -> str:
    return (
        "💳 Недостаточно средств для запуска копирования.\n\n"
        f"• Стоимость: <b>{usd(bill.price_cents)}</b>\n"
        f"• Ваш баланс: <b>{usd(bill.balance_cents)}</b>\n"
        f"• Не хватает: <b>{usd(bill.price_cents - bill.balance_cents)}</b>\n\n"
        "Пополните баланс и начните копирование заново."
    )
