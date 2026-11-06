"""The videos of a game played in the Mini App reach the chat like bought ones."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, using
from shop_bot.services.messages import send
from shop_bot.services.notify import order_to_admins
from shop_bot.services.videos import video_screen

logger = logging.getLogger(__name__)


async def send_prize(bot: Bot, maker: async_sessionmaker, config: Settings, order_id: int) -> None:
    """Sends the videos and tells the admins. A Telegram failure is logged, not raised: the play
    is already settled and the order stays in the player's history."""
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
        await send(bot, order.user_id, await video_screen(uow, bot, order))
    await order_to_admins(bot, config, uow, order)
