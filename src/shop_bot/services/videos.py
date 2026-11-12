"""«🎬 Купить видео»: links from the archive, sold by count, never the same twice while new ones last.

It is a payable of the common payment flow (services/payables.py): the buyer pays an invoice with
Stars or CryptoBot and `deliver` hands the videos out, once, when the invoice is paid."""

from dataclasses import dataclass

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import t
from shop_bot.services.locks import buy_lock
from shop_bot.services.payables import Kind, Payable
from shop_bot.services.pricing import parse_amounts
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

SOURCE = "video"


@dataclass(frozen=True)
class Terms:
    options: tuple[int, ...]  # the counts on the buttons
    price_cents: int  # per video, in US cents
    price_stars: int  # per video, in Telegram Stars
    minimum: int  # of «Своё количество»
    maximum: int

    def total(self, count: int) -> int:
        return count * self.price_cents

    def total_stars(self, count: int) -> int:
        return count * self.price_stars


async def terms(uow: Uow) -> Terms:
    try:
        options = parse_amounts(await uow.settings.get("video_options"))
    except ValueError:
        options = ()
    minimum = max(1, await uow.settings.get_int("video_min"))
    maximum = max(minimum, await uow.settings.get_int("video_max"))
    return Terms(
        options,
        await uow.settings.get_int("video_price_cents"),
        await uow.settings.get_int("video_price_stars"),
        minimum,
        maximum,
    )


async def check_count(uow: Uow, count: int) -> Terms:
    """The terms, when `count` can be bought now; otherwise a Notice for the buyer."""
    current = await terms(uow)
    if count not in current.options and not current.minimum <= count <= current.maximum:
        raise Notice(
            t("Можно купить от {min} до {max} видео.", min=current.minimum, max=current.maximum)
        )
    stock = await uow.videos.count()
    if not stock:
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    if stock < count:
        raise Notice(
            t("В архиве доступно {count} видео. Выберите меньшее количество.", count=stock)
        )
    return current


def order_name(count: int) -> str:
    return f"🎬 Видео ×{count}"


async def quote(uow: Uow, count: int) -> Payable:
    current = await check_count(uow, count)
    return Payable(
        kind=SOURCE,
        item=count,
        title=t("Видео: {count}", count=count),
        description=t("{count} видео из архива магазина", count=count),
        cents=current.total(count),
        stars=current.total_stars(count),
    )


async def deliver(uow: Uow, invoice: Invoice) -> int:
    """Hands `invoice.item` videos to the buyer: the ones they have not had yet first. Raises
    Notice when the archive has too few; the caller rolls everything back then."""
    count = invoice.item
    async with buy_lock:
        links = await uow.videos.pick(invoice.user_id, count)
        if len(links) < count:
            raise Notice(t("Видео пока нет в наличии. Загляните позже."))
        order = await uow.orders.add(
            Order(
                user_id=invoice.user_id,
                product_name=order_name(count),
                price_cents=invoice.cents,
                total_cents=invoice.cents,
                promo_code=invoice.promo_code,
                status="delivered",
                content="\n".join(link.url for link in links),
                source=SOURCE,
            )
        )
        await uow.videos.issue(invoice.user_id, order.id, links)
        await uow.deliveries.enqueue(order)
        return order.id


async def order_screen(uow: Uow, bot: Bot, order: Order, admin: bool = False) -> Rendered:
    """The links of an order of videos (bought or won), as the buyer sees them."""
    head = t("Заказ №{id}. Ваши видео:", id=order.id)
    return await goods_screen(uow, bot, order, "video_bought", head, admin)


async def video_screen(uow: Uow, bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    order = await uow.orders.get(invoice.order_id) if invoice.order_id else None
    if order is None:
        return await compose(uow, "video_bought", admin=admin)
    return await order_screen(uow, bot, order, admin)


KIND = Kind(
    code=1, key=SOURCE, quote=quote, deliver=deliver, screen=video_screen, back="videos_classic"
)
