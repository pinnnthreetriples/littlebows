"""The parts of opening an invoice that belong to goods which run out (a limited edition holds a
copy for the buyer: see services/payables.py `Kind.reserve`)."""

from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.purchases import KINDS


async def lifetime(uow: Uow, kind: str, method: str) -> int:
    """Minutes the invoice lives: a crypto invoice of goods that run out lives as long as its
    hold, everything else `invoice_minutes`."""
    own = KINDS[kind].lifetime
    if own is not None and method in CRYPTO_METHODS:
        return await own(uow)
    return await uow.settings.get_int("invoice_minutes")


async def hold(uow: Uow, invoice: Invoice) -> None:
    """A crypto invoice of goods that run out holds a copy first, because a payment inside the
    invoice's life cannot be refused. A Notice when none is left: the invoice is closed."""
    reserve = KINDS[invoice.kind].reserve
    if reserve is None or invoice.method not in CRYPTO_METHODS:
        return
    invoice_id = invoice.id
    refusal = await reserve(uow, invoice)
    if refusal is not None:
        await uow.invoices.claim(invoice_id, ("pending",), status="failed")
        await uow.commit()
        raise Notice(t(refusal))


async def fail(uow: Uow, invoice: Invoice) -> None:
    """The provider refused to make a link: the invoice is closed and its copy goes back."""
    invoice.status = "failed"
    release = KINDS[invoice.kind].release
    if release is not None:
        await release(uow, invoice)
    await uow.commit()
