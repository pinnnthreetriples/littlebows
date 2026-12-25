"""The videos of a game played in the Mini App reach the chat as the player's prize.

The message goes once (`orders.notified_at`). Videos in the queue to the chat (video_delivery.py) are
sent by the queue, whatever becomes of the message; plain links have nothing but the message. When
Telegram could not answer (passing.py) or the bot stopped before it, the job sends it (`send_left`) for
ANNOUNCE_WINDOW after the order was made, and never before the game has shown the prize: a deck still
held for the player's choice is no «delivered» order, any other is left alone for SHOWN_AFTER."""

import logging
from datetime import timedelta

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import Order
from shop_bot.repos.uow import Uow
from shop_bot.services.fulfil import ANNOUNCE_WINDOW
from shop_bot.services.games.award import SOURCE
from shop_bot.services.games.reveal import REVEAL_WAIT
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import BASE, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.passing import may_pass
from shop_bot.services.render import Rendered
from shop_bot.services.retries import Retries
from shop_bot.services.user_admin import GIFT
from shop_bot.services.video_delivery import DeliveryPending
from shop_bot.services.videos import order_screen

logger = logging.getLogger(__name__)
SCREEN = "game_prize"
SHOWN_AFTER = timedelta(seconds=2 * REVEAL_WAIT)  # the page's own wait, and time for its message
_retries = Retries(timedelta(minutes=1), timedelta(minutes=5), timedelta(minutes=15))
_sending: set[int] = set()  # orders whose message is on its way right now
_told: set[int] = set()  # the message went, but the mark was not saved


async def send_prize(bot: Bot, maker: async_sessionmaker, order_id: int) -> None:
    """Sends the videos, once. A send failure is logged, not raised: the play is already settled,
    the order stays in the player's history and the job tries again."""
    await _send_once(bot, maker, order_id)


async def send_left(uow: Uow, bot: Bot, maker: async_sessionmaker) -> None:
    """The job's step: the messages nobody got yet, an admin's gifts too. It stops when Telegram
    cannot answer: the others would wait in vain, and they go first the next time."""
    now = utc_now()
    left = await uow.orders.untold((SOURCE, GIFT), now - ANNOUNCE_WINDOW, now - SHOWN_AFTER)
    await uow.commit()  # no connection is held while Telegram answers
    for order_id in _retries.ready(left, now):
        try:
            if not await _send_once(bot, maker, order_id):
                break
        except Exception:  # one broken prize never stops the others
            logger.exception("Prize of order %s: the job failed to send it", order_id)
            _retries.failed(order_id, utc_now())


async def prize_screen(uow: Uow, bot: Bot, order: Order) -> Rendered:
    """A play's videos come with «game_prize», never «Спасибо за покупку»; any other order (an
    admin's gift) is shown as before."""
    if order.source != SOURCE:
        return await order_screen(uow, bot, order)
    return await goods_screen(uow, bot, order, SCREEN, "", admin=False)


async def _send_once(bot: Bot, maker: async_sessionmaker, order_id: int) -> bool:
    """False when Telegram could not answer: worth another try."""
    if order_id in _sending:  # the job comes every 30 seconds, also in the middle of a send
        return True
    _sending.add(order_id)
    try:
        async with maker() as session:
            return await _tell(bot, Uow(session), order_id)
    finally:
        _sending.discard(order_id)


async def _tell(bot: Bot, uow: Uow, order_id: int) -> bool:
    order = await uow.orders.get(order_id)
    if order is None or order.notified_at is not None:
        return True
    if order_id not in _told:
        try:
            await _send(bot, uow, order)
        except DeliveryPending as error:
            logger.info("Prize of order %s is pending delivery: %s", order_id, error)
            return True
        except (TelegramAPIError, MessengerError, OSError) as error:
            logger.warning("Could not send the prize of order %s: %s", order_id, error)
            if may_pass(error):
                _retries.failed(order_id, utc_now())
                return False
        _told.add(order_id)
    order.notified_at = utc_now()
    await uow.commit()
    _told.discard(order_id)
    _retries.done(order_id)
    return True


async def _send(bot: Bot, uow: Uow, order: Order) -> None:
    user_id = order.user_id
    user = await uow.users.get(user_id)
    with using(user.lang if user is not None and user.lang else BASE):
        screen = await prize_screen(uow, bot, order)
        await uow.commit()  # no connection is held while Telegram answers
        await send_screen(bot, user_id, screen)
