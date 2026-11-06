"""Pieces shared by the promo-code tests: a code, a user, an invoice that carries it."""

from datetime import datetime

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow

NOW = datetime(2026, 11, 7, 12, 0)  # UTC


def make_code(**changes: object) -> PromoCode:
    """25% off videos, switched on, unlimited, unless `changes` say otherwise."""
    values: dict[str, object] = {
        "code": "SALE",
        "percent": 25,
        "scopes": ["video"],
        "active": True,
        "uses": 0,
        "max_uses": None,
        "per_user": None,
    }
    return PromoCode(**(values | changes))


async def add_user(uow: Uow, user_id: int) -> None:
    if await uow.users.get(user_id) is None:
        uow.add(User(id=user_id, first_name="t"))
        await uow.flush()


async def paid_invoice(uow: Uow, user_id: int, code: str | None = "SALE") -> Invoice:
    """An invoice for one video at the 25% price that carries `code` (not marked paid yet)."""
    await add_user(uow, user_id)
    invoice = Invoice(
        user_id=user_id,
        kind="video",
        item=1,
        method="stars",
        status="pending",
        cents=75,
        stars=60,
        promo_code=code,
        discount_pct=25,
    )
    await uow.invoices.add(invoice)
    return invoice
