"""«🎬 Купить видео»: links from the archive, sold by count, never the same twice while new ones last.

It is a payable of the common payment flow (services/payables.py): the buyer pays an invoice with
Stars or CryptoBot and `deliver` hands the videos out, once, when the invoice is paid."""

from dataclasses import dataclass

from aiogram import Bot

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import parse_post
from shop_bot.services.errors import Notice
from shop_bot.services.game_discount import own
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import mark, t
from shop_bot.services.identity import is_discord
from shop_bot.services.lifetime import utc_now
from shop_bot.services.locks import buy_lock
from shop_bot.services.payables import Kind, Payable, take_off
from shop_bot.services.pricing import parse_amounts
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose
from shop_bot.services.video_starter import available, pick

SOURCE = "video"
# The view that takes a count to the common payment screen (handlers/user/videos.py): a button
# with a count is SysCb(name=CONFIRM, arg=count).
CONFIRM = "video_confirm"
# «Ещё 2 видео — цена» under bought videos: the screen's slot and the count it sells.
MORE_SLOT = "video_more"
MORE = 2
MORE_LABEL = mark("🎬 Ещё {count} видео — {price}")
# A bought order of more videos than this is not sent to the chat, where it would bury everything
# else: the buyer opens the videos in «Мой архив», one tap each.
CHAT_MAX = 3
ARCHIVE_HEAD = mark("Заказ №{id}. Ваши видео: {count}")
IN_ARCHIVE = mark("Они в вашем архиве: нажмите на номер видео, и оно придёт в чат.")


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
    """Validate quantity and pricing terms; quote_for checks stock for this buyer."""
    current = await terms(uow)
    if count not in current.options and not current.minimum <= count <= current.maximum:
        raise Notice(
            t("Можно купить от {min} до {max} видео.", min=current.minimum, max=current.maximum)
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


def _posts(order: Order) -> list[str]:
    return [line.strip() for line in order.content.splitlines() if line.strip()]


def in_archive(order: Order) -> bool:
    """Whether the order's videos wait in the archive instead of coming to the chat: a bought
    order of more than CHAT_MAX channel posts, in Telegram. Won and gifted videos, links that are
    not channel posts and Discord are delivered as before."""
    posts = _posts(order)
    return (
        order.source == SOURCE
        and not is_discord(order.user_id)
        and len(posts) > CHAT_MAX
        and all(parse_post(line) is not None for line in posts)
    )


async def deliver(uow: Uow, invoice: Invoice) -> int:
    """Reserve the frozen starter sequence, then ordinary videos, in the paid transaction.
    A stock Notice rolls back the plan, order, history and delivery queue together."""
    count = invoice.item
    await uow.video_starter.lock(invoice.user_id)
    async with buy_lock:
        links = await pick(uow, invoice.user_id, count)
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
        if not in_archive(order):
            await uow.deliveries.enqueue(order)
        return order.id


async def more_rows(uow: Uow, user_id: int) -> Rows:
    """The green «Ещё 2 видео — 120⭐» of a buyer in Telegram: one tap opens the payment screen of
    MORE videos (the view CONFIRM). The price is in Stars and with the buyer's own discount, as
    that screen will count it. No row when MORE cannot be bought or Stars have no price."""
    current = await terms(uow)
    fits = MORE in current.options or current.minimum <= MORE <= current.maximum
    if is_discord(user_id) or not fits or current.price_stars <= 0:
        return []
    mine = await own(uow, user_id, utc_now())
    stars = take_off(current.total_stars(MORE), mine.percent if mine else 0)
    label = t(MORE_LABEL, count=MORE, price=f"{stars}⭐")
    return [[cb(label, SysCb(name=CONFIRM, arg=MORE).pack(), "success")]]


async def order_screen(
    uow: Uow, bot: Bot, order: Order, admin: bool = False, offer: bool = False
) -> Rendered:
    """The links of an order of videos (bought or won), as the buyer sees them; `offer` puts
    «Ещё 2 видео» under them (bought videos only)."""
    slots = {MORE_SLOT: await more_rows(uow, order.user_id)} if offer else None
    # An order already in the queue to the chat (made before big orders went to the archive) is
    # shown as it was delivered.
    if in_archive(order) and not await uow.deliveries.queued(order.id):
        head = t(ARCHIVE_HEAD, id=order.id, count=len(_posts(order)))
        tail = f"{head}\n\n📂 {t(IN_ARCHIVE)}"
        return await compose(uow, "video_bought", tail=tail, slots=slots, admin=admin)
    head = t("Заказ №{id}. Ваши видео:", id=order.id)
    return await goods_screen(uow, bot, order, "video_bought", head, admin, slots)


async def video_screen(uow: Uow, bot: Bot, invoice: Invoice, admin: bool = False) -> Rendered:
    order = await uow.orders.get(invoice.order_id) if invoice.order_id else None
    if order is None:
        slots = {MORE_SLOT: await more_rows(uow, invoice.user_id)}
        return await compose(uow, "video_bought", slots=slots, admin=admin)
    return await order_screen(uow, bot, order, admin, offer=True)


KIND = Kind(
    code=1,
    key=SOURCE,
    quote=quote,
    deliver=deliver,
    screen=video_screen,
    back="videos_regular",
    check=available,
)
