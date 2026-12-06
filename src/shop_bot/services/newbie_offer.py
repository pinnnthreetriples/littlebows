"""The newbie's offer, right after the scenario's video (services/games/scenarios.py `finished`):
the personal discount on regular videos (services/personal_discount.py) and a pack of tries at
the usual price. It is made once, when the scenario ends and the discount is given; who already
had a discount (or a code of the automatic notifications) gets no offer.

In the chat it is the DB screen «newbie_offer»: the owner's text, the player's name above it and
the end of the discount under it."""

import logging
from zoneinfo import ZoneInfo

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.personal_discount import active
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

SCREEN = "newbie_offer"
PACK = 5  # the pack of tries offered, at its usual price
HELLO = mark("🎉 {name}, видео твоё!")
HELLO_ANON = mark("🎉 Видео твоё!")
UNTIL = mark("⏳ Скидка действует до {time} по Москве")
logger = logging.getLogger(__name__)


async def offer_screen(uow: Uow, user_id: int, tz: ZoneInfo, admin: bool = False) -> Rendered:
    """The chat's offer for `user_id`; without an active discount, the screen as the owner sees
    it in the editor (no end under it)."""
    user = await uow.users.get(user_id)
    name = user.first_name if user else ""
    head = t(HELLO, name=name) if name else t(HELLO_ANON)
    mine = await active(uow, user_id, utc_now())
    tail = ""
    if mine is not None:
        tail = t(UNTIL, time=localize(mine.ends_at, tz).strftime("%d.%m %H:%M"))
    return await compose(uow, SCREEN, head=f"{head} ", tail=tail, admin=admin)


async def send_offer(bot: Bot, maker: async_sessionmaker, user_id: int, tz: ZoneInfo) -> None:
    """Sends the offer to the chat, after the scenario's video. A failure is logged: the discount
    is given and works on the payment screen all the same."""
    try:
        async with maker() as session:
            uow = Uow(session)
            user = await uow.users.get(user_id)
            with using(user.lang if user is not None and user.lang else BASE):
                await send_screen(bot, user_id, await offer_screen(uow, user_id, tz))
    except (MessengerError, OSError) as error:
        logger.warning("The newbie's offer did not reach %s: %s", user_id, error)
