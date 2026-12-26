"""Opening an invoice for a payable with Stars or CryptoBot.

What happens once it is paid (settling, delivery, the message to the buyer) is services/fulfil.py."""

import logging
from datetime import timedelta

from aiogram import Bot

from shop_bot import analytics
from shop_bot.config import Settings
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.cryptobot.provider import CryptoBotProvider
from shop_bot.payments.errors import PaymentError
from shop_bot.payments.provider import CryptoProvider
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import payment_effects
from shop_bot.services.i18n import mark, t
from shop_bot.services.invoice_hold import fail, hold, lifetime
from shop_bot.services.lifetime import expiry, time_left, utc_now
from shop_bot.services.payables import Payable, Price, price_of
from shop_bot.services.promo import USED_UP, refusal
from shop_bot.services.purchases import quote_for
from shop_bot.services.stars import open_stars_invoice

# An invoice stays open this long after its lifetime: a late payment is still settled.
CRYPTO_GRACE = timedelta(hours=3)
OPEN_INVOICES_MAX = 3
# An invoice with less lifetime left than this is not handed out again: it may die before payment.
REUSE_MIN_LEFT = timedelta(minutes=10)
logger = logging.getLogger(__name__)

# Method -> the setting that switches it on and the message shown when it is off.
METHODS = {
    "cryptobot": ("cryptobot_enabled", mark("Оплата через CryptoBot временно недоступна.")),
    "stars": ("stars_enabled", mark("Оплата звёздами временно недоступна.")),
}


def cryptobot(config: Settings) -> CryptoBot | None:
    if config.cryptobot_token is None or not config.cryptobot_api_base:
        return None
    return CryptoBot(config.cryptobot_api_base, config.cryptobot_token.get_secret_value())


def provider(config: Settings, method: str) -> CryptoProvider | None:
    """The provider of a crypto method, None when it is not configured. Stars have none: the
    stars bot reports their payments itself."""
    if method == "cryptobot":
        client = cryptobot(config)
        return CryptoBotProvider(client) if client is not None else None
    return None


async def method_is_on(uow: Uow, config: Settings, method: str, stars_bot: Bot | None) -> bool:
    client = stars_bot if method == "stars" else provider(config, method)
    return client is not None and await uow.settings.get_bool(METHODS[method][0])


async def ensure_available(
    uow: Uow, config: Settings, method: str, stars_bot: Bot | None = None
) -> CryptoProvider | Bot:
    client = stars_bot if method == "stars" else provider(config, method)
    if (
        method not in METHODS
        or client is None
        or not await uow.settings.get_bool(METHODS[method][0])
    ):
        raise Notice(t(METHODS.get(method, METHODS["stars"])[1]))
    return client


async def _twin(
    uow: Uow,
    invoice_kind: str,
    user_id: int,
    item: int,
    method: str,
    price: Price,
    paid: frozenset[int],
) -> Invoice | None:
    """The same unpaid invoice, when it still lives long enough: a second tap shows the same link
    instead of opening another invoice at the provider. Never one of `paid`: the buyer has paid it
    already, and a second payment of one invoice gives nothing."""
    minutes = await uow.settings.get_int("invoice_minutes")
    for invoice in await uow.invoices.open_for(user_id):
        if (
            (invoice.kind, invoice.item, invoice.method) == (invoice_kind, item, method)
            and (invoice.cents, invoice.stars) == (price.cents, price.stars)
            and invoice.pay_url
            and invoice.id not in paid
            and time_left(invoice, minutes) >= REUSE_MIN_LEFT
        ):
            return invoice
    return None


async def _release_oldest(uow: Uow, user_id: int) -> list[Invoice]:
    """At the limit the oldest unpaid invoices are closed (still honoured if they get paid).
    Returns them: the caller deletes the CryptoBot ones at the provider after its commit."""
    released = (await uow.invoices.open_for(user_id))[OPEN_INVOICES_MAX - 1 :]
    for invoice in released:
        await uow.invoices.release(invoice.id)
    return released


async def close_at_provider(uow: Uow, client: CryptoProvider, invoice: Invoice) -> bool:
    """Deletes a cancelled, unpaid crypto invoice at the provider, so it cannot be paid any
    more, and marks it "expired". Best effort: when the provider refuses (it may have been paid
    this very moment) it stays "cancelled", still polled and honoured, and False is returned.
    Call it with no write open: it commits."""
    invoice_id = invoice.id
    try:
        await client.cancel(invoice.external_id or "")
    except PaymentError as error:
        logger.warning("%s invoice %s was not deleted: %s", invoice.method, invoice_id, error)
        return False
    await uow.invoices.expire(invoice_id)
    await uow.commit()
    return True


async def _delete_at_provider(uow: Uow, config: Settings, released: list[Invoice]) -> list[Invoice]:
    """Closes the released crypto invoices at their providers; the ones it could not close
    (a provider that cannot close invoices leaves them open until they end)."""
    failed = []
    for invoice in released:
        if invoice.method not in CRYPTO_METHODS or not invoice.external_id:
            continue
        client = provider(config, invoice.method)
        if client is None:
            continue  # no provider configured: nothing can be paid there or polled any more
        if not client.can_cancel or not await close_at_provider(uow, client, invoice):
            failed.append(invoice)
    return failed


async def _close_promo_rivals(
    uow: Uow, config: Settings, user_id: int, code: str, keep: int | None
) -> None:
    """A promo code is a discount on ONE purchase, and the discount is frozen into an invoice when
    it is opened. So the buyer's earlier unpaid invoices with the same code are closed first
    (a CryptoBot one is deleted at the provider): two of them paid would use the code twice,
    past its limits. A Notice when one cannot be closed now, so the second is not opened.
    The invoice `keep` (the one about to be shown again) stays."""
    rivals = [i for i in await uow.invoices.live_with_promo(user_id, code) if i.id != keep]
    if not rivals:
        return
    for rival in rivals:
        await uow.invoices.release(rival.id)
    await uow.commit()
    if await _delete_at_provider(uow, config, rivals):
        raise Notice(t("Не удалось создать счёт. Попробуй через минуту."))


async def _open_at_provider(
    client: CryptoProvider | Bot, invoice: Invoice, payable: Payable, minutes: int
) -> tuple[str, str]:
    """Returns the provider's invoice id (with a prefix) and the payment link."""
    if isinstance(client, Bot):
        return f"stars:{invoice.id}", await open_stars_invoice(client, invoice, payable)
    opened = await client.create_invoice(
        f"inv-{invoice.id}", invoice.cents, payable.title, timedelta(minutes=minutes)
    )
    return opened.external_id, opened.pay_url


def _new_invoice(
    user_id: int, kind: str, item: int, method: str, price: Price, minutes: int
) -> Invoice:
    return Invoice(
        user_id=user_id,
        kind=kind,
        item=item,
        method=method,
        cents=price.cents,
        stars=price.stars,
        discount_pct=price.percent,
        promo_code=price.discount.code,
        expires_at=expiry(minutes),
    )


async def _issue(uow: Uow, invoice: Invoice) -> Invoice:
    await uow.invoices.add(invoice)
    # Commit before the provider call: an open write would hold SQLite's lock until it answers.
    await uow.commit()
    return invoice


async def open_invoice(
    uow: Uow,
    config: Settings,
    user_id: int,
    kind: str,
    item: int,
    method: str,
    stars_bot: Bot | None = None,
    paid: frozenset[int] = frozenset(),
    place: str | None = None,
) -> Invoice:
    """An invoice with a payment link for `item` of `kind`, paid by `method`; a Notice for the
    buyer when it cannot be made (the item is gone, the method is off, the provider is down).
    `paid`: the invoices his page saw paid, whose money may not have reached the server yet.
    `place`: the screen it is asked for from (places.py); the same invoice shown again keeps the first."""
    payable = await quote_for(uow, user_id, kind, item)
    client = await ensure_available(uow, config, method, stars_bot)
    price = await price_of(uow, user_id, payable)
    if price.cents <= 0 or price.stars <= 0:
        raise Notice(t("Для этого товара цена не задана. Напиши менеджеру."))
    twin = await _twin(uow, kind, user_id, item, method, price, paid)
    if price.discount.code is not None:
        await _close_promo_rivals(
            uow, config, user_id, price.discount.code, twin.id if twin is not None else None
        )
    if twin is not None:
        return twin
    released = await _release_oldest(uow, user_id)
    minutes = await lifetime(uow, kind, method)
    invoice = _new_invoice(user_id, kind, item, method, price, minutes)
    invoice.place = place
    await _issue(uow, invoice)
    await hold(uow, invoice)
    try:
        invoice.external_id, invoice.pay_url = await _open_at_provider(
            client, invoice, payable, minutes
        )
    except PaymentError as error:
        await fail(uow, invoice)
        raise Notice(t("Не удалось создать счёт. Попробуй через минуту.")) from error
    await uow.commit()
    analytics.invoice_event("invoice_created", invoice)
    await _delete_at_provider(uow, config, released)  # best effort: a failure keeps them polled
    return invoice


async def open_free(uow: Uow, user_id: int, kind: str, item: int) -> Invoice:
    """A paid invoice for an item a 100% promo code makes free: no provider, no money. It is
    taken by the buyer's code in one statement, so a double tap or two tabs make one purchase;
    the goods are then given like those of any paid invoice (fulfil.deliver), once."""
    payable = await quote_for(uow, user_id, kind, item)
    price = await price_of(uow, user_id, payable)
    code = price.discount.code
    not_free = t("Этот заказ не бесплатный: выбери способ оплаты.")
    if code is None or not price.free:
        raise Notice(not_free)
    await uow.rollback()  # a fresh transaction whose first statement takes the write lock
    if not await uow.users.clear_promo(user_id, code):
        await uow.rollback()
        raise Notice(not_free)  # a second tap: the first one has taken the code
    now = utc_now()
    invoice = Invoice(
        user_id=user_id,
        kind=kind,
        item=item,
        method="promo",
        status="paid",
        cents=0,
        stars=0,
        discount_pct=price.percent,
        promo_code=code,
        paid_at=now,
        expires_at=now,
    )
    await uow.invoices.add(invoice)
    if not await payment_effects(uow, invoice):
        await uow.rollback()  # the code ran out meanwhile: nothing was given, nothing is kept
        why = await refusal(uow, await uow.promos.by_code(code), user_id, kind, now)
        raise Notice(t(why or USED_UP))
    await uow.commit()
    analytics.invoice_event("invoice_paid", invoice)
    return invoice
