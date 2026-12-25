"""The newbie's offer, right after the scenario's video (services/games/scenarios.py `finished`):
the personal discount on regular videos (services/personal_discount.py) and a pack of tries at
its price. It is made once, when the scenario ends and the discount is given; who already
had a discount (or a code of the automatic notifications) gets no offer.

In the chat it is the DB screen «newbie_offer»: the owner's text, the player's name above it and
the end of the discount under it. In the Mini App it is a screen of its own after the video's
win (`made_by`), and a badge in the lobby while the discount lasts (`offer_json`); its «buy
videos» opens the bot by the link /start START (handlers/user/start.py)."""

import logging
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.entities import name_marks
from shop_bot.services.games.tries import quote
from shop_bot.services.i18n import BASE, mark, t, using
from shop_bot.services.identity import shown_name
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.payables import own_price
from shop_bot.services.personal_discount import active
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

SCREEN = "newbie_offer"
PACK = 5  # the pack of tries offered, at the price of that pack
START = "videos"  # t.me/<bot>?start=videos opens the regular videos
HELLO = mark("🎉 {name}, видео твоё!")
HELLO_ANON = mark("🎉 Видео твоё!")
UNTIL = mark("⏳ Скидка действует до {time} по Москве")
logger = logging.getLogger(__name__)


async def offer_screen(uow: Uow, user_id: int, tz: ZoneInfo, admin: bool = False) -> Rendered:
    """The chat's offer for `user_id`; without an active discount, the screen as the owner sees
    it in the editor (no end under it)."""
    user = await uow.users.get(user_id)
    name = shown_name(user.first_name) if user else ""
    head = t(HELLO, name=name) if name else t(HELLO_ANON)
    mine = await active(uow, user_id, utc_now())
    tail = ""
    if mine is not None:
        tail = t(UNTIL, time=localize(mine.ends_at, tz).strftime("%d.%m %H:%M"))
    return await compose(
        uow,
        SCREEN,
        head=f"{head} ",
        head_entities=name_marks(head, name),
        tail=tail,
        admin=admin,
        as_rich=True,
    )


async def send_offer(bot: Bot, maker: async_sessionmaker, user_id: int, tz: ZoneInfo) -> None:
    """Sends the offer to the chat, after the scenario's video. A failure is logged: the discount
    is given and works on the payment screen all the same."""
    try:
        async with maker() as session:
            uow = Uow(session)
            user = await uow.users.get(user_id)
            with using(user.lang if user is not None and user.lang else BASE):
                screen = await offer_screen(uow, user_id, tz)
                await uow.commit()  # no connection is held while Telegram answers
                await send_screen(bot, user_id, screen)
    except (MessengerError, OSError) as error:
        logger.warning("The newbie's offer did not reach %s: %s", user_id, error)


async def offer_json(uow: Uow, user_id: int, now: datetime, bot_name: str) -> dict[str, Any] | None:
    """The offer as the Mini App shows it, while the discount can be used; None otherwise.
    `left` is in seconds from `now` (UTC): the page counts down from when it got it."""
    mine = await active(uow, user_id, now)
    if mine is None:
        return None
    pack = own_price(await quote(uow, PACK))
    return {
        "percent": mine.percent,
        "left": max(0, int((mine.ends_at - now).total_seconds())),
        "pack": {"count": PACK, "stars": pack.stars, "cents": pack.cents},
        "videos_url": f"https://t.me/{bot_name}?start={START}" if bot_name else "",
    }


async def made_by(uow: Uow, play_id: int, user_id: int) -> bool:
    """The play `play_id` ended the player's scenario with the offer."""
    run = await uow.scenarios.run_of(user_id)
    play = await uow.games.play_by_id(play_id)
    if run is None or play is None or run.offer_at is None:
        return False
    return play.scenario_run_id == run.id and play.created_at == run.offer_at
