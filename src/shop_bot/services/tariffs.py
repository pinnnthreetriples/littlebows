"""«💎 Полный доступ»: tariffs, each one an archive link the buyer gets after paying for it.

A tariff is a payable of the common payment flow (services/payables.py): the buyer pays an invoice
with Stars or CryptoBot and `deliver` records the purchase, once, when the invoice is paid; the
link is then shown (and sent) by `bought_screen` and listed in the archive (services/archive.py)."""

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose
from shop_bot.services.tariff_texts import description_of, name_of

SOURCE = "full_access"
GONE = mark("Этот тариф сейчас недоступен.")
NO_LINK = mark("Ссылка на этот тариф ещё не добавлена.")


def is_ready(tariff: FullAccessTariff) -> bool:
    """It has everything a buyer needs: the link and both prices."""
    return bool(tariff.url) and tariff.price_stars > 0 and tariff.price_cents > 0


def for_sale(tariff: FullAccessTariff) -> bool:
    return tariff.enabled and is_ready(tariff)


async def on_sale(uow: Uow) -> list[FullAccessTariff]:
    return [tariff for tariff in await uow.tariffs.all() if for_sale(tariff)]


async def quote(uow: Uow, tariff_id: int) -> Payable:
    tariff = await uow.tariffs.get(tariff_id)
    if tariff is None or not for_sale(tariff):
        raise Notice(t(GONE))
    name = name_of(tariff)
    text, raw = description_of(tariff)
    return Payable(
        kind=SOURCE,
        item=tariff.id,
        title=name,
        description=text.strip() or name,
        cents=tariff.price_cents,
        stars=tariff.price_stars,
        details=text,
        details_entities=tuple(load_entities(raw)),
    )


async def deliver(uow: Uow, invoice: Invoice) -> int | None:
    """Records the purchase: the buyer gets the link as the tariff has it now. A tariff paused
    after the invoice was opened is still given; one without a link cannot be (a Notice: the
    invoice stays paid and the bot tries again)."""
    tariff = await uow.tariffs.get(invoice.item)
    if tariff is None or not tariff.url:
        raise Notice(t(NO_LINK))
    await uow.tariffs.add_purchase(
        TariffPurchase(
            user_id=invoice.user_id,
            tariff_id=tariff.id,
            tariff_name=tariff.name,
            url=tariff.url,
            method=invoice.method,
            cents=invoice.cents,
            stars=invoice.stars,
            promo_code=invoice.promo_code,
            invoice_id=invoice.id,
        )
    )
    return None


async def purchase_name(uow: Uow, purchase: TariffPurchase) -> str:
    """The tariff's name in the buyer's language; the name it had when bought, once it is gone."""
    tariff = await uow.tariffs.get(purchase.tariff_id) if purchase.tariff_id else None
    return name_of(tariff) if tariff is not None else purchase.tariff_name


async def link_screen(uow: Uow, key: str, purchase: TariffPurchase, admin: bool) -> Rendered:
    """The screen `key` with the tariff's name above and its link below the text."""
    head = f"{await purchase_name(uow, purchase)}\n\n"
    return await compose(uow, key, head=head, tail=purchase.url, admin=admin)


async def bought_screen(uow: Uow, bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    """What the buyer sees once the tariff is paid: its link."""
    purchase = await uow.tariffs.by_invoice(invoice.id)
    if purchase is None:
        return await compose(uow, "full_access_bought", admin=admin)
    return await link_screen(uow, "full_access_bought", purchase, admin)


KIND = Kind(
    code=2, key=SOURCE, quote=quote, deliver=deliver, screen=bought_screen, back="full_access"
)
