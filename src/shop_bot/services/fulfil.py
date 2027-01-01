"""A paid invoice: the goods are given exactly once, then the buyer is told.

Money first: the invoice moves to "paid" with one conditional UPDATE (`mark_paid`; checkout.py
creates a free one already paid), so a payment is never lost. `deliver` then moves it to "delivered"
with another one in the same transaction that gives the goods: a second caller - the poller, the
stars job, a double tap on «Проверить оплату», another process - finds nothing to claim, and a
crash in between rolls both back so the next try starts again. The buyer's message is sent after
the commit and remembered (`notified_at`); a lost one is sent again by the background job. While
one is on its way nobody else sends it (`telling`): the bot is one process."""

import logging
from collections.abc import Awaitable, Callable, Generator
from contextlib import contextmanager
from datetime import timedelta
from functools import partial

from aiogram import Bot
from sqlalchemy.exc import SQLAlchemyError

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.provider import CryptoProvider
from shop_bot.repos.invoices import PAYABLE
from shop_bot.repos.uow import Uow
from shop_bot.services import admin_alerts
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import BASE, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import SendFailed, Unreachable, send_screen
from shop_bot.services.notify import to_admins, to_client, who
from shop_bot.services.promo import consume
from shop_bot.services.purchases import KINDS
from shop_bot.services.staff.accounting import record_sale
from shop_bot.services.video_delivery import DeliveryPending

logger = logging.getLogger(__name__)
ANNOUNCE_WINDOW = timedelta(hours=1)  # a message that cannot be sent is retried this long
_told: set[int] = set()  # invoices whose buyer heard "paid, not given yet"
_alerted: set[int] = set()
_telling: set[int] = set()  # invoices whose buyer is being told right now


async def mark_paid(
    uow: Uow, invoice_id: int, charge_id: str | None = None, *, config: Settings | None = None
) -> bool:
    """unpaid -> paid in one statement: True for exactly one caller. The caller commits."""
    values: dict[str, object] = {"status": "paid", "paid_at": utc_now()}
    if charge_id:
        values["stars_charge_id"] = charge_id
    if not await uow.invoices.claim(invoice_id, PAYABLE, **values):
        return False
    invoice = await uow.invoices.get(invoice_id)
    if invoice is not None:
        await uow.refresh(invoice)  # reload user_id if a web guest merged during polling
        buyer = await uow.users.get(invoice.user_id)
        if buyer is not None:
            await uow.refresh(buyer)  # reload banned/blocked if an admin updated buyer mid-poll
        await payment_effects(uow, invoice, config=config)  # money is honoured past code's limit
    return True


async def payment_effects(uow: Uow, invoice: Invoice, *, config: Settings | None = None) -> bool:
    """What must happen when an invoice is paid: freeze starter set, consume promo, record sale."""
    if invoice.kind == "video":
        await uow.video_starter.freeze(invoice.user_id)
    ok = await consume(uow, invoice, utc_now())
    await record_sale(uow, invoice, config=config)
    return ok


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


@contextmanager
def telling(invoice_id: int) -> Generator[bool]:
    """Around telling the buyer about the goods, up to the commit of `notified_at`. False when
    someone else is at it: the background job comes every 30 seconds, also in the middle of a
    send, and the invoice is not marked yet."""
    if invoice_id in _telling:
        yield False
        return
    _telling.add(invoice_id)
    try:
        yield True
    finally:
        _telling.discard(invoice_id)


async def announce(uow: Uow, bot: Bot, invoice_id: int) -> None:
    """Sends the buyer the goods' screen, once; a send that failed for a passing reason is tried
    again by `deliver_paid`."""
    with telling(invoice_id) as mine:
        if mine:
            await _announce(uow, bot, invoice_id)


async def _announce(uow: Uow, bot: Bot, invoice_id: int) -> None:
    invoice = await uow.invoices.get(invoice_id)
    if invoice is None:
        return
    await uow.refresh(invoice)  # loaded before another send ended, it would look untold
    if invoice.notified_at is not None or await uow.invoices.is_refunded(invoice_id):
        return
    user = await uow.users.get(invoice.user_id)
    lang = user.lang if user is not None and user.lang else BASE
    try:
        with using(lang):
            screen = await KINDS[invoice.kind].screen(uow, bot, invoice, False)
            await uow.commit()  # no connection is held while Telegram answers
            await send_screen(bot, invoice.user_id, screen)
    except DeliveryPending:
        return
    except Unreachable as error:  # the buyer blocked the bot or closed DMs: no point in retrying
        logger.info("Invoice %s: the buyer cannot be reached: %s", invoice_id, error)
    except SendFailed as error:
        logger.warning("Invoice %s: the goods message was not sent: %s", invoice_id, error)
        return
    except Exception:  # a screen that cannot be built is this invoice's problem, not the others'
        logger.exception("Invoice %s: the goods message could not be built", invoice_id)
        await uow.rollback()  # it stays unannounced: tried again until ANNOUNCE_WINDOW ends
        return
    await uow.invoices.mark_announced(invoice_id, utc_now())
    await uow.commit()


async def _tell_buyer(uow: Uow, bot: Bot, invoice_id: int, user_id: int, why: str) -> None:
    """Tells the buyer, once, that a paid order is not given yet."""
    if invoice_id in _told:
        return
    _told.add(invoice_id)
    told = False
    try:
        told = await to_client(
            bot,
            uow,
            user_id,
            "Оплата получена, но выдать заказ сейчас не получилось: {reason} "
            "Мы выдадим его, как только получится — писать не нужно.",
            reason=why,
        )
    except Exception:  # the admins hear of the invoice all the same
        logger.exception("Invoice %s: the buyer was not told", invoice_id)
        await uow.rollback()
    if not told:
        _told.discard(invoice_id)  # told on a later tick


async def _undeliverable(uow: Uow, bot: Bot, config: Settings, invoice_id: int, why: str) -> None:
    invoice = await uow.invoices.get(invoice_id)
    if invoice is None:
        return
    user_id, goods = invoice.user_id, f"{invoice.kind}, {invoice.item}"
    await _tell_buyer(uow, bot, invoice_id, user_id, why)
    if invoice_id not in _alerted:
        _alerted.add(invoice_id)
        told = await to_admins(
            uow,
            bot,
            config,
            f"⚠️ Оплаченный счёт №{invoice_id} ({goods}) от "
            f"{await who(uow, user_id)} не выдан: {why} Бот повторяет попытку каждые полминуты; "
            "если выдать нечем — верните оплату.",
        )
        if not told:
            _alerted.discard(invoice_id)  # told on a later tick


async def _broken(uow: Uow, bot: Bot, config: Settings, invoice_id: int) -> None:
    """Tells the admins, once, that a paid invoice is not given because of a bug. Nothing of the
    error goes into the message (it may carry a secret): the log has it."""
    if invoice_id in _alerted:
        return
    _alerted.add(invoice_id)
    told = False
    try:
        invoice = await uow.invoices.get(invoice_id)
        if invoice is not None:
            told = await to_admins(
                uow,
                bot,
                config,
                f"⚠️ Оплаченный счёт №{invoice_id} ({invoice.kind}, {invoice.item}) от "
                f"{await who(uow, invoice.user_id)} не выдан из-за ошибки в боте. Бот повторяет "
                "попытку каждые полминуты, подробности — в журнале бота; если ошибка не "
                "пройдёт, выдайте заказ вручную или верните оплату.",
            )
    except Exception:  # the alert's own failure stops nothing either
        logger.exception("Invoice %s: the admins were not told", invoice_id)
    if not told:
        _alerted.discard(invoice_id)  # told on a later tick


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
    except Exception:  # a bug in giving this invoice: the others and the job go on
        logger.exception("Invoice %s: delivery failed", invoice_id)
        await uow.rollback()
        await _broken(uow, bot, config, invoice_id)
        return False
    await announce(uow, bot, invoice_id)
    latest = await uow.invoices.get(invoice_id)
    return latest is not None and latest.status == "delivered"


async def _each(uow: Uow, ids: list[int], step: Callable[[int], Awaitable[object]]) -> None:
    """One invoice that fails is logged and left for the next tick; the others go on."""
    for invoice_id in ids:
        try:
            await step(invoice_id)
        except Exception:
            logger.exception("Invoice %s: the background job failed on it", invoice_id)
            await uow.rollback()


async def deliver_paid(uow: Uow, bot: Bot, config: Settings) -> None:
    """The background job: everything paid and not given yet, then every message not sent yet."""
    # The ids first: every step may roll the session back, which expires the loaded rows.
    paid = [i.id for i in await uow.invoices.paid_undelivered()]
    await _each(uow, paid, partial(complete, uow, bot, config))
    untold = [i.id for i in await uow.invoices.unannounced(utc_now() - ANNOUNCE_WINDOW)]
    await _each(uow, untold, partial(announce, uow, bot))


async def check_crypto(
    uow: Uow,
    client: CryptoProvider,
    invoice: Invoice,
    *,
    config: Settings | None = None,
) -> str | None:
    """Asks the provider about an unpaid invoice. "paid" when this call took the payment,
    "expired" when the provider says the invoice is dead, "unknown" when the provider has no such
    invoice (an empty answer: deleted, or a glitch), None while it is active and unpaid;
    PaymentError when it fails."""
    invoice_id = invoice.id
    status = await client.get_status(invoice.external_id or "")
    if status == "paid":
        # The invoice is priced in USD, so the provider only marks it paid for the full amount.
        claimed = await mark_paid(uow, invoice_id, config=config)
        buyer = await uow.users.get(invoice.user_id) if claimed else None
        # Stars are refused before they are taken, crypto cannot be
        if buyer is not None and buyer.banned:
            await admin_alerts.keep(
                uow,
                f"⚠️ Забаненный покупатель {await who(uow, invoice.user_id)} оплатил криптой счёт "
                f"№{invoice_id} ({invoice.kind}, {invoice.item}), выставленный до бана. Товар бот выдаст.",
            )
        await uow.commit()
        if claimed:
            analytics.invoice_event("invoice_paid", invoice)
        return "paid" if claimed else None
    if status == "unknown":
        # A cancelled invoice is one the buyer left for a newer one: checkout deletes it at the
        # provider, so its silence is expected, not news. (When that deletion failed it is still
        # known to the provider, still polled, and honoured if paid; the poller deletes it again.)
        level = logging.DEBUG if invoice.status == "cancelled" else logging.WARNING
        logger.log(level, "%s does not know the invoice %s", invoice.method, invoice_id)
        return "unknown"
    if status in ("expired", "failed"):
        await uow.invoices.expire(invoice_id)
        await uow.commit()
        return "expired"
    return None
