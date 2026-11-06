"""«🎬 Купить видео»: links from the archive, sold by count, never the same twice while new ones last.

Paid from the balance, or with stars: the stars invoice remembers the count, and once the stars bot
credits it the purchase completes by itself (`paid_videos`)."""

import logging
from dataclasses import dataclass

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError

from shop_bot.config import Settings
from shop_bot.db.models.shop import Order, TopUp
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import BASE, t, using
from shop_bot.services.locks import buy_lock
from shop_bot.services.messages import send
from shop_bot.services.notify import order_to_admins, referral_paid, to_client
from shop_bot.services.pricing import parse_amounts
from shop_bot.services.shop import _charge, _pay_referrer

logger = logging.getLogger(__name__)
SOURCE = "video"


@dataclass(frozen=True)
class Terms:
    options: tuple[int, ...]  # the counts on the buttons
    price_cents: int  # per video
    minimum: int  # of «Своё количество»
    maximum: int

    def total(self, count: int) -> int:
        return count * self.price_cents


async def terms(uow: Uow) -> Terms:
    try:
        options = parse_amounts(await uow.settings.get("video_options"))
    except ValueError:
        options = ()
    minimum = max(1, await uow.settings.get_int("video_min"))
    maximum = max(minimum, await uow.settings.get_int("video_max"))
    return Terms(options, await uow.settings.get_int("video_price_cents"), minimum, maximum)


async def check_count(uow: Uow, count: int) -> Terms:
    """The terms, when `count` can be bought now; otherwise a Notice for the buyer."""
    current = await terms(uow)
    if count not in current.options and not current.minimum <= count <= current.maximum:
        raise Notice(
            t("Можно купить от {min} до {max} видео.", min=current.minimum, max=current.maximum)
        )
    if not await uow.videos.count():
        raise Notice(t("Видео пока нет в наличии. Загляните позже."))
    return current


def order_name(count: int) -> str:
    return f"🎬 Видео ×{count}"


async def buy_videos(uow: Uow, user_id: int, count: int, total: int, topup_id: int = 0) -> Order:
    """Debits `total` and hands out `count` videos in one transaction. With `topup_id` the
    invoice that paid for them is consumed: a second call for it buys nothing (Notice)."""
    async with buy_lock:
        if topup_id and not await uow.videos.take_paid(topup_id):
            raise Notice(t("Эти видео уже выданы."))
        user = await uow.users.get(user_id)
        links = await uow.videos.pick(user_id, count)
        if user is None or len(links) < count:
            await uow.rollback()
            raise Notice(t("Видео пока нет в наличии. Загляните позже."))
        order = await uow.orders.add(
            Order(
                user_id=user_id,
                product_id=None,
                product_name=order_name(count),
                price_cents=total,
                total_cents=total,
                status="delivered",
                content="\n".join(link.url for link in links),
                source=SOURCE,
            )
        )
        await _charge(uow, user, order)
        await uow.videos.issue(user_id, order.id, links)
        order.ref_bonus_cents = await _pay_referrer(uow, user, order)
        await uow.commit()
        return order


async def video_screen(uow: Uow, bot: Bot, order: Order, admin: bool = False):
    head = t("Заказ №{id}. Ваши видео:", id=order.id)
    return await goods_screen(uow, bot, order, "video_bought", head, admin)


async def announce(bot: Bot, config: Settings, uow: Uow, order: Order) -> None:
    await order_to_admins(bot, config, uow, order)
    await referral_paid(bot, uow, order)


async def paid_videos(uow: Uow, bot: Bot, config: Settings, topup: TopUp) -> None:
    """After a stars invoice for videos is credited: buys them and sends them to the buyer.
    Should it fail, the money stays on the balance and the buyer is told so."""
    if not topup.videos:
        return
    # Read before the purchase: its rollback on a failure expires the row's loaded values.
    topup_id, user_id, count, total = topup.id, topup.user_id, topup.videos, topup.amount_cents
    try:
        order = await buy_videos(uow, user_id, count, total, topup_id)
    except Notice as notice:
        logger.warning("Videos of top-up %s not issued: %s", topup_id, notice)
        await to_client(
            bot,
            uow,
            user_id,
            "Не удалось выдать видео: {reason} Деньги остались на балансе.",
            reason=str(notice),
        )
        return
    user = await uow.users.get(order.user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        try:
            await send(bot, order.user_id, await video_screen(uow, bot, order))
        except TelegramAPIError as error:  # the videos stay in «Мои видео»
            logger.warning("Could not send the videos of order %s: %s", order.id, error)
    await announce(bot, config, uow, order)
