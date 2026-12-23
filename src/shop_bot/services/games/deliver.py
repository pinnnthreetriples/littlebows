"""The videos of a game played in the Mini App reach the chat as the player's prize."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.games.award import SOURCE
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import BASE, using
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.render import Rendered
from shop_bot.services.video_delivery import DeliveryPending
from shop_bot.services.videos import order_screen

logger = logging.getLogger(__name__)
SCREEN = "game_prize"


async def send_prize(bot: Bot, maker: async_sessionmaker, order_id: int) -> None:
    """Sends the videos. A send failure is logged, not raised: the play
    is already settled and the order stays in the player's history."""
    try:
        async with maker() as session:
            await _send(bot, Uow(session), order_id)
    except DeliveryPending as error:
        logger.info("Prize of order %s is pending delivery: %s", order_id, error)
    except (TelegramAPIError, MessengerError, OSError) as error:
        logger.warning("Could not send the prize of order %s: %s", order_id, error)


async def prize_screen(uow: Uow, bot: Bot, order: Order) -> Rendered:
    """A play's videos come with «game_prize», never «Спасибо за покупку»; any other order (an
    admin's gift) is shown as before."""
    if order.source != SOURCE:
        return await order_screen(uow, bot, order)
    return await goods_screen(uow, bot, order, SCREEN, "", admin=False)


async def _send(bot: Bot, uow: Uow, order_id: int) -> None:
    order = await uow.orders.get(order_id)
    if order is None:
        return
    user = await uow.users.get(order.user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        screen = await prize_screen(uow, bot, order)
        await uow.commit()  # no connection is held while Telegram answers
        await send_screen(bot, order.user_id, screen)
