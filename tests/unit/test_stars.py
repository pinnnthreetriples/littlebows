"""The stars bot answers the pre-checkout: only the payer own pending invoice for its exact stars."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.stars import EXPIRED, checkout_error
from tests.unit.stars_fakes import OWNER, PAYER, invoice


async def _verdict(
    maker: async_sessionmaker, payload: str, payer: int = OWNER, total: int = 160, cur: str = "XTR"
) -> str | None:
    async with maker() as session:
        return await checkout_error(Uow(session), payer, payload, cur, total)


async def test_the_exact_pending_invoice_of_the_payer_passes(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await invoice(sessionmaker)
    assert await _verdict(sessionmaker, f"inv-{invoice_id}") is None


@pytest.mark.parametrize(
    ("payload", "payer", "total", "currency"),
    [
        ("inv-1", PAYER, 160, "XTR"),  # somebody else
        ("inv-1", OWNER, 159, "XTR"),  # another amount
        ("inv-1", OWNER, 160, "USD"),  # another currency
        ("inv-999", OWNER, 160, "XTR"),  # no such invoice
        ("topup-1", OWNER, 160, "XTR"),  # a retired balance top-up
        ("hello", OWNER, 160, "XTR"),
    ],
)
async def test_anything_else_is_refused_with_a_reason(
    sessionmaker: async_sessionmaker, payload: str, payer: int, total: int, currency: str
) -> None:
    await invoice(sessionmaker)
    assert await _verdict(sessionmaker, payload, payer, total, currency)


@pytest.mark.parametrize("status", ["paid", "delivered", "cancelled", "expired", "refunded"])
async def test_a_closed_invoice_is_refused(sessionmaker: async_sessionmaker, status: str) -> None:
    invoice_id = await invoice(sessionmaker, status=status)
    assert await _verdict(sessionmaker, f"inv-{invoice_id}")


async def test_an_invoice_past_its_lifetime_is_refused(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await invoice(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        found = await uow.invoices.get(invoice_id)
        assert found is not None
        found.expires_at = datetime.now() - timedelta(days=1)
        await uow.commit()
    assert await _verdict(sessionmaker, f"inv-{invoice_id}") == EXPIRED


async def test_switching_stars_off_refuses_everything(sessionmaker: async_sessionmaker) -> None:
    invoice_id = await invoice(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("stars_enabled", "0")
        await uow.commit()
    assert await _verdict(sessionmaker, f"inv-{invoice_id}")
