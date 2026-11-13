"""A paid invoice: the goods are given exactly once, then the buyer is told.

Money first: the invoice moves to "paid" with one conditional UPDATE (services/checkout.py's
providers call `mark_paid`), so a payment is never lost. `deliver` then moves it to "delivered"
with another one in the same transaction that gives the goods: a second caller - the poller, the
stars job, a double tap on «Проверить оплату», another process - finds nothing to claim, and a
crash in between rolls both back so the next try starts again. The buyer's message is sent after
the commit and remembered (`notified_at`); a lost one is sent again by the background job."""

import logging
from datetime import timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError
from sqlalchemy.exc import SQLAlchemyError

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.cryptobot.client import is_expired as cryptobot_expired
from shop_bot.payments.cryptobot.client import is_paid as cryptobot_paid
from shop_bot.repos.invoices import PAYABLE
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messages import send
from shop_bot.services.notify import to_admins, to_client, who
from shop_bot.services.promo import consume
from shop_bot.services.purchases import KINDS
from shop_bot.services.video_delivery import DeliveryPending

logger = logging.getLogger(__name__)
ANNOUNCE_WINDOW = timedelta(hours=1)  # a message that cannot be sent is retried this long
_told: set[int] = set()  # invoices whose buyer heard "paid, not given yet"
_alerted: set[int] = set()


async def mark_paid(uow: Uow, invoice_id: int, charge_id: str | None = None) -> bool:
    """unpaid -> paid in one statement: True for exactly one caller. The caller commits."""
    values: dict[str, object] = {"status": "paid", "paid_at": utc_now()}
    if charge_id:
        values["stars_charge_id"] = charge_id
    if not await uow.invoices.claim(invoice_id, PAYABLE, **values):
        return False
    invoice = await uow.invoices.get(invoice_id)
    if invoice is not None:
        if invoice.kind == "video":
            await uow.video_starter.freeze(invoice.user_id)
        await consume(uow, invoice, utc_now())  # the promo code is used by a paid purchase only
    return True


async def deliver(uow: Uow, invoice_id: int) -> Invoice | None:
    """Gives the goods of a paid invoice; the invoice when this call gave them, None when they
    were given before. Raises Notice when they cannot be given now: the invoice stays "paid"."""
    await uow.rollback()
    if not await uow.invoices.claim(
        invoice_id, ("paid",), status="delivered", delivered_at=utc_now()
    ):
        await uow.rollback()
        return None
    invoice = await uow.invoices.get(invoice_id)
    if invoice is None:
        await uow.rollback()
        return None
    await uow.refresh(invoice)
    try:
        invoice.order_id = await KINDS[invoice.kind].deliver(uow, invoice)
        order = await uow.orders.get(invoice.order_id) if invoice.order_id else None
        if order is not None and order.status == "delivering":
            invoice.status = "delivering"
        await uow.commit()
    except BaseException:  # a Notice, a database error or a cancelled task: nothing is kept
        await uow.rollback()
        raise
    return invoice


async def announce(uow: Uow, bot: Bot, invoice_id: int) -> None:
    """Sends the buyer the goods' screen, once; a send that failed for a passing reason is tried
    again by `resend`."""
    invoice = await uow.invoices.get(invoice_id)
    if invoice is None or invoice.notified_at is not None:
        return
    user = await uow.users.get(invoice.user_id)
    lang = user.lang if user is not None and user.lang else BASE
    try:
        with using(lang):
            screen = await KINDS[invoice.kind].screen(uow, bot, invoice, False)
            await send(bot, invoice.user_id, screen)
    except DeliveryPending:
        return
    except TelegramForbiddenError as error:  # the buyer blocked the bot: no point in retrying
        logger.info("Invoice %s: the buyer cannot be reached: %s", invoice_id, error)
    except TelegramAPIError as error:
        logger.warning("Invoice %s: the goods message was not sent: %s", invoice_id, error)
        return
    except Exception:  # a screen that cannot be built is this invoice's problem, not the others'
        logger.exception("Invoice %s: the goods message could not be built", invoice_id)
        await uow.rollback()  # it stays unannounced: tried again until ANNOUNCE_WINDOW ends
        return
    await uow.invoices.mark_announced(invoice_id, utc_now())
    await uow.commit()


async def _undeliverable(uow: Uow, bot: Bot, config: Settings, invoice_id: int, why: str) -> None:
    invoice = await uow.invoices.get(invoice_id)
    if invoice is None:
        return
    user_id = invoice.user_id
    if invoice_id not in _told:
        _told.add(invoice_id)
        await to_client(
            bot,
            uow,
            user_id,
            "Оплата получена, но выдать заказ сейчас не получилось: {reason} "
            "Мы выдадим его, как только получится — писать не нужно.",
            reason=why,
        )
    if invoice_id not in _alerted:
        _alerted.add(invoice_id)
        await to_admins(
            uow,
            bot,
            config,
            f"⚠️ Оплаченный счёт №{invoice_id} ({invoice.kind}, {invoice.item}) от "
            f"{await who(uow, user_id)} не выдан: {why} Бот повторяет попытку каждые полминуты; "
            "если выдать нечем — верните оплату.",
        )


async def complete(uow: Uow, bot: Bot, config: Settings, invoice_id: int) -> bool:
    """Delivers a paid invoice and tells the buyer. True once the goods are given, by this call
    or an earlier one; False when they could not be given now (the job tries again)."""
    try:
        await deliver(uow, invoice_id)
    except Notice as notice:
        await _undeliverable(uow, bot, config, invoice_id, str(notice))
        return False
    except SQLAlchemyError:
        logger.exception("Invoice %s: delivery hit a database error", invoice_id)
        await uow.rollback()
        return False
    await announce(uow, bot, invoice_id)
    latest = await uow.invoices.get(invoice_id)
    return latest is not None and latest.status == "delivered"


async def deliver_paid(uow: Uow, bot: Bot, config: Settings) -> None:
    """The background job: everything paid and not given yet, then every message not sent yet."""
    # The ids first: every step may roll the session back, which expires the loaded rows.
    for invoice_id in [i.id for i in await uow.invoices.paid_undelivered()]:
        await complete(uow, bot, config, invoice_id)
    for invoice_id in [i.id for i in await uow.invoices.unannounced(utc_now() - ANNOUNCE_WINDOW)]:
        await announce(uow, bot, invoice_id)


async def check_crypto(uow: Uow, client: CryptoBot, invoice: Invoice) -> str | None:
    """Asks CryptoBot about an unpaid invoice. "paid" when this call took the payment, "expired"
    when the provider says the invoice is dead, "unknown" when the provider has no such invoice
    (an empty answer: deleted, or a glitch), None while it is active and unpaid; PaymentError
    when it fails."""
    invoice_id = invoice.id
    data = await client.get_invoice((invoice.external_id or "").removeprefix("cb:"))
    if cryptobot_paid(data):
        # The invoice is priced in USD, so CryptoBot only marks it paid for the full amount.
        claimed = await mark_paid(uow, invoice_id)
        await uow.commit()
        return "paid" if claimed else None
    if not data:
        # A cancelled invoice is one the buyer left for a newer one: checkout deletes it at the
        # provider, so its silence is expected, not news. (When that deletion failed it is still
        # known to the provider, still polled, and honoured if paid; the poller deletes it again.)
        level = logging.DEBUG if invoice.status == "cancelled" else logging.WARNING
        logger.log(level, "CryptoBot does not know the invoice %s", invoice_id)
        return "unknown"
    if cryptobot_expired(data):
        await uow.invoices.expire(invoice_id)
        await uow.commit()
        return "expired"
    return None
