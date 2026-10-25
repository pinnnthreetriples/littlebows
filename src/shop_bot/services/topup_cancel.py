"""Cancelling a buyer's open invoices without ever losing a payment that is on its way.

Statuses after a cancel (the column is a plain string, no migration):
- "cancelled": closed: Crypto Pay confirmed deleteInvoice, or a stars invoice, whose
  pre-checkout refuses anything that is not pending. Money that arrives anyway is credited.
- "abandoned": the provider was not told (no delete API, or the call failed). Money may still
  arrive, so the row stays payable (credit accepts it) and polled until the usual grace ends.
"""

import logging

from shop_bot.config import Settings
from shop_bot.db.models.shop import TopUp
from shop_bot.payments.credit import Credit
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.topup import open_topups, poll_topup, provider

logger = logging.getLogger(__name__)
_busy: set[int] = set()


def try_enter(user_id: int) -> bool:
    """False when this user's cancel is already running: a double tap does nothing twice."""
    if user_id in _busy:
        return False
    _busy.add(user_id)
    return True


def leave(user_id: int) -> None:
    _busy.discard(user_id)


async def credit_paid(
    uow: Uow, config: Settings, topups: list[TopUp]
) -> list[tuple[TopUp, Credit]]:
    """Asks the provider about every invoice; the ones that turned out paid are credited."""
    found: list[tuple[TopUp, Credit]] = []
    for topup in topups:
        client = provider(config, topup.method)
        if client is None:
            continue
        try:
            done = await poll_topup(uow, client, topup)
        except PaymentError as error:
            logger.warning("Top-up %s could not be checked before cancelling: %s", topup.id, error)
            continue
        if done is not None and done.result in ("paid", "underpaid"):
            found.append((topup, done))
    return found


async def _delete_at_provider(config: Settings, topup: TopUp) -> bool:
    client = provider(config, topup.method)
    if not isinstance(client, CryptoBot) or not topup.external_id:
        return False
    try:
        await client.delete_invoice(topup.external_id.removeprefix("cb:"))
    except PaymentError as error:
        logger.warning("CryptoBot did not delete the invoice of top-up %s: %s", topup.id, error)
        return False
    return True


async def cancel_all(uow: Uow, config: Settings, user_id: int) -> None:
    """Closes every pending invoice of the user; call credit_paid first."""
    for topup in await open_topups(uow, user_id):
        closed = topup.method == "stars" or await _delete_at_provider(config, topup)
        await uow.topups.release(topup.id, "cancelled" if closed else "abandoned")
        await uow.commit()
