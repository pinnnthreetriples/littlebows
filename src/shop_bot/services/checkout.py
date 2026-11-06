"""Opening an invoice for a payable with Stars or CryptoBot.

What happens once it is paid (settling, delivery, the message to the buyer) is services/fulfil.py."""

import logging
from datetime import timedelta

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.invoices import Invoice
from shop_bot.payments.cryptobot.client import CryptoBot
from shop_bot.payments.errors import PaymentError
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import expiry, time_left, utc_now
from shop_bot.services.payables import Payable, Price, price_of
from shop_bot.services.pricing import CENTS
from shop_bot.services.promo import USED_UP, consume, refusal
from shop_bot.services.purchases import KINDS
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


def provider(config: Settings, method: str) -> CryptoBot | None:
    """The provider to poll; stars have none, the stars bot reports their payments itself."""
    return cryptobot(config) if method == "cryptobot" else None


async def method_is_on(uow: Uow, config: Settings, method: str, stars_bot: Bot | None) -> bool:
    client = stars_bot if method == "stars" else provider(config, method)
    return client is not None and await uow.settings.get_bool(METHODS[method][0])


async def ensure_available(
    uow: Uow, config: Settings, method: str, stars_bot: Bot | None = None
) -> CryptoBot | Bot:
    client = stars_bot if method == "stars" else provider(config, method)
    if (
        method not in METHODS
        or client is None
        or not await uow.settings.get_bool(METHODS[method][0])
    ):
        raise Notice(t(METHODS.get(method, METHODS["stars"])[1]))
    return client


async def _twin(
    uow: Uow, invoice_kind: str, user_id: int, item: int, method: str, price: Price
) -> Invoice | None:
    """The same unpaid invoice, when it still lives long enough: a second tap shows the same link
    instead of opening another invoice at the provider."""
    minutes = await uow.settings.get_int("invoice_minutes")
    for invoice in await uow.invoices.open_for(user_id):
        if (
            (invoice.kind, invoice.item, invoice.method) == (invoice_kind, item, method)
            and (invoice.cents, invoice.stars) == (price.cents, price.stars)
            and invoice.pay_url
            and time_left(invoice, minutes) >= REUSE_MIN_LEFT
        ):
            return invoice
    return None


async def _release_oldest(uow: Uow, user_id: int) -> None:
    """At the limit the oldest unpaid invoices are closed (still honoured if they get paid)."""
    open_invoices = await uow.invoices.open_for(user_id)
    for invoice in open_invoices[OPEN_INVOICES_MAX - 1 :]:
        await uow.invoices.release(invoice.id)


async def _open_at_provider(
    client: CryptoBot | Bot, invoice: Invoice, payable: Payable, minutes: int
) -> tuple[str, str]:
    """Returns the provider's invoice id (with a prefix) and the payment link."""
    if isinstance(client, Bot):
        return f"stars:{invoice.id}", await open_stars_invoice(client, invoice, payable)
    data = await client.create_invoice(
        invoice.cents / CENTS, f"inv-{invoice.id}", payable.title, minutes
    )
    return f"cb:{data['invoice_id']}", data["bot_invoice_url"]


async def open_invoice(
    uow: Uow,
    config: Settings,
    user_id: int,
    kind: str,
    item: int,
    method: str,
    stars_bot: Bot | None = None,
) -> Invoice:
    """An invoice with a payment link for `item` of `kind`, paid by `method`; a Notice for the
    buyer when it cannot be made (the item is gone, the method is off, the provider is down)."""
    payable = await KINDS[kind].quote(uow, item)
    client = await ensure_available(uow, config, method, stars_bot)
    price = await price_of(uow, user_id, payable)
    if price.cents <= 0 or price.stars <= 0:
        raise Notice(t("Для этого товара цена не задана. Напишите менеджеру."))
    twin = await _twin(uow, kind, user_id, item, method, price)
    if twin is not None:
        return twin
    await _release_oldest(uow, user_id)
    minutes = await uow.settings.get_int("invoice_minutes")
    invoice = Invoice(
        user_id=user_id,
        kind=kind,
        item=item,
        method=method,
        cents=price.cents,
        stars=price.stars,
        discount_pct=price.discount.percent,
        promo_code=price.discount.code,
        expires_at=expiry(minutes),
    )
    await uow.invoices.add(invoice)
    # Commit before the provider call: an open write would hold SQLite's lock until it answers.
    await uow.commit()
    try:
        invoice.external_id, invoice.pay_url = await _open_at_provider(
            client, invoice, payable, minutes
        )
    except PaymentError as error:
        invoice.status = "failed"
        await uow.commit()
        raise Notice(t("Не удалось создать счёт. Попробуйте через минуту.")) from error
    await uow.commit()
    return invoice


async def open_free(uow: Uow, user_id: int, kind: str, item: int) -> Invoice:
    """A paid invoice for an item a 100% promo code makes free: no provider, no money. It is
    taken by the buyer's code in one statement, so a double tap or two tabs make one purchase;
    the goods are then given like those of any paid invoice (fulfil.deliver), once."""
    payable = await KINDS[kind].quote(uow, item)
    price = await price_of(uow, user_id, payable)
    code = price.discount.code
    not_free = t("Этот заказ не бесплатный: выберите способ оплаты.")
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
        discount_pct=price.discount.percent,
        promo_code=code,
        paid_at=now,
        expires_at=now,
    )
    await uow.invoices.add(invoice)
    if not await consume(uow, invoice, now):
        await uow.rollback()  # the code ran out meanwhile: nothing was given, nothing is kept
        why = await refusal(uow, await uow.promos.by_code(code), user_id, kind, now)
        raise Notice(t(why or USED_UP))
    await uow.commit()
    return invoice
