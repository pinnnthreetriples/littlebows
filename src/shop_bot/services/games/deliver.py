"""The prize of a game played in the Mini App reaches the chat like a bought product."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import BASE, t, using
from shop_bot.services.messages import send
from shop_bot.services.notify import order_to_admins, referral_paid
from shop_bot.services.screens import compose

logger = logging.getLogger(__name__)


async def send_prize(bot: Bot, maker: async_sessionmaker, config: Settings, order_id: int) -> None:
    """Sends the goods (or the note that the manager will issue them) and tells the admins.
    A Telegram failure is logged, not raised: the play is already settled and the order stays
    in «Покупки», where the player finds the goods."""
    try:
        async with maker() as session:
            await _send(bot, Uow(session), config, order_id)
    except (TelegramAPIError, OSError) as error:
        logger.warning("Could not send the prize of order %s: %s", order_id, error)


async def _send(bot: Bot, uow: Uow, config: Settings, order_id: int) -> None:
    order = await uow.orders.get(order_id)
    if order is None:
        return
    user = await uow.users.get(order.user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        if order.content:
            head = t("Заказ №{id}. Ваш товар:", id=order.id)
            screen = await goods_screen(uow, bot, order, "bought", head, False)
        else:
            tail = t("Заказ №{id} принят. Менеджер выдаст товар и напишет вам.", id=order.id)
            screen = await compose(uow, "bought", tail=tail)
        await send(bot, order.user_id, screen)
    await order_to_admins(bot, config, uow, order)
    await referral_paid(bot, uow, order)
