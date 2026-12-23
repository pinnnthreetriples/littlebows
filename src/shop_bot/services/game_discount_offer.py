"""What a player is offered once a game gave a discount (services/game_discount.py): the chat's
screen «game_discount» and the same deal for the Mini App.

The chat screen is the owner's text with {one}, {many} and {count} filled in — what the discount
saves on one video and on RECOMMENDED of them, the count the offer pushes (a line whose number
cannot be given is left out whole) — with the player's name and the won percent above it, the end
of the discount under it and a button per count with its price after the discount: one tap opens
the payment screen of that count (the view services/videos.py CONFIRM).

The prices are counted with the discount the buyer's next purchase really gets (`own`): when a
bigger one is already his, the screen says so instead of promising the smaller one.

In the Mini App the deal is the `offer` of the state and of the play (`offer_json`): the newbie's
offer as it was, or this one (`won`) with the counts, their prices and the links that open the
bot on the payment screen of a count (/start videos_<count>, handlers/user/start.py)."""

import logging
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import Bot
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Screen
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import newbie_offer
from shop_bot.services.entities import load_entities, name_marks
from shop_bot.services.game_discount import own
from shop_bot.services.i18n import BASE, mark, screen_body, t, using
from shop_bot.services.identity import shown_name
from shop_bot.services.lifetime import utc_now
from shop_bot.services.messenger import MessengerError, send_screen
from shop_bot.services.payables import take_off
from shop_bot.services.personal_discount import Active
from shop_bot.services.pricing import usd
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose
from shop_bot.services.video_counts import fill
from shop_bot.services.videos import CONFIRM, Terms, terms

SCREEN = "game_discount"
SLOT = "discount_options"
RECOMMENDED = 5  # the count the offer pushes: the discount is for one purchase
SHOWN = 4  # count buttons at most
SAMPLE = 25  # the percent the owner sees in the editor while he has no discount himself
PLACEHOLDER = re.compile(r"\{(one|many|count)\}")
HELLO = mark("🎉 {name}, тебе выпала скидка {percent}%!")
HELLO_ANON = mark("🎉 Тебе выпала скидка {percent}%!")
BIGGER = mark("У тебя уже есть скидка {percent}% — она больше, цены ниже посчитаны с ней.")
HOT = mark("🔥 {count} видео — {price} вместо {was}")
OPTION = mark("{count} видео — {price}")
logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Option:
    """A count the offer shows, with its price before and after the discount."""

    count: int
    price: str
    was: str
    hot: bool  # the recommended one


def _money(stars: int, cents: int, in_stars: bool) -> str:
    return f"{stars}⭐" if in_stars else usd(cents)


def _fits(count: int, current: Terms) -> bool:
    return count in current.options or current.minimum <= count <= current.maximum


def _counts(current: Terms) -> list[int]:
    """The recommended count first, then the owner's bigger ones; without it, his buttons."""
    if not _fits(RECOMMENDED, current):
        return list(current.options)[:SHOWN]
    return [RECOMMENDED, *(n for n in current.options if n > RECOMMENDED)][:SHOWN]


@dataclass(frozen=True)
class Deal:
    """The counts to buy with `percent` off, and what it saves (the screen's {one} and {many};
    "" when RECOMMENDED cannot be bought)."""

    percent: int
    options: list[Option]
    one: str = ""
    many: str = ""

    @property
    def tip(self) -> dict[str, str]:
        count = str(RECOMMENDED) if self.many else ""
        return {"one": self.one, "many": self.many, "count": count}


async def deal_of(uow: Uow, percent: int) -> Deal:
    """The deal at `percent` off, in Stars (in dollars when there is no Stars price)."""
    current = await terms(uow)
    in_stars = current.price_stars > 0

    def price(count: int, off: int) -> str:
        stars, cents = current.total_stars(count), current.total(count)
        return _money(take_off(stars, off), take_off(cents, off), in_stars)

    def saved(count: int) -> str:
        stars, cents = current.total_stars(count), current.total(count)
        return _money(stars - take_off(stars, percent), cents - take_off(cents, percent), in_stars)

    options = [
        Option(n, price(n, percent), price(n, 0), n == RECOMMENDED) for n in _counts(current)
    ]
    if not _fits(RECOMMENDED, current):
        return Deal(percent, options)
    return Deal(percent, options, saved(1), saved(RECOMMENDED))


def _rows(deal: Deal) -> Rows:
    """The recommended count on a row of its own, the others two in a row."""
    hot = [
        [cb(t(HOT, count=o.count, price=o.price, was=o.was), _confirm(o.count), "success")]
        for o in deal.options
        if o.hot
    ]
    rest = [
        cb(t(OPTION, count=o.count, price=o.price), _confirm(o.count), "success")
        for o in deal.options
        if not o.hot
    ]
    return [*hot, *(rest[i : i + 2] for i in range(0, len(rest), 2))]


def _body(screen: Screen) -> tuple[str, list[MessageEntity]]:
    text, raw = screen_body(screen)
    return text, load_entities(raw)


def _confirm(count: int) -> str:
    return SysCb(name=CONFIRM, arg=count).pack()


async def discount_screen(
    uow: Uow, user_id: int, tz: ZoneInfo, won: Active | None = None, admin: bool = False
) -> Rendered:
    """The chat's screen for the discount `won` (None: the buyer's own one now; with none at all,
    the screen as the owner sees it in the editor, at SAMPLE percent and without an end)."""
    mine = await own(uow, user_id, utc_now())
    won = won or mine
    percent = won.percent if won else SAMPLE
    deal = await deal_of(uow, max(percent, mine.percent if mine else 0))
    user = await uow.users.get(user_id)
    name = shown_name(user.first_name) if user else ""
    head = t(HELLO, name=name, percent=percent) if name else t(HELLO_ANON, percent=percent)
    if deal.percent > percent:
        head += "\n" + t(BIGGER, percent=deal.percent)
    tail = ""
    if won is not None:
        tail = t(newbie_offer.UNTIL, time=localize(won.ends_at, tz).strftime("%d.%m %H:%M"))
    screen = await uow.screens.get(SCREEN)
    body = None
    if screen is not None:
        text, entities = fill(*_body(screen), deal.tip, PLACEHOLDER)
        body = (text.rstrip(), entities)
    return await compose(
        uow,
        SCREEN,
        head=f"{head}\n\n",
        head_entities=name_marks(head, name),
        head_title=True,
        body=body,
        tail=tail,
        slots={SLOT: _rows(deal)},
        admin=admin,
        as_rich=True,
    )


async def send_discount(
    bot: Bot, maker: async_sessionmaker, user_id: int, play_id: int, tz: ZoneInfo
) -> None:
    """Sends the chat's screen of the discount the play gave. A failure is logged: the discount
    is given and works on the payment screen all the same."""
    try:
        async with maker() as session:
            uow = Uow(session)
            found = await uow.discounts.won_of_play(play_id)
            if found is None or found[1].expires_at is None:
                return
            won = Active(found[0].percent, found[1].code, found[1].expires_at, won=True)
            user = await uow.users.get(user_id)
            with using(user.lang if user is not None and user.lang else BASE):
                screen = await discount_screen(uow, user_id, tz, won)
                await uow.commit()  # no connection is held while Telegram answers
                await send_screen(bot, user_id, screen)
    except (MessengerError, OSError) as error:
        logger.warning("The won discount's screen did not reach %s: %s", user_id, error)


def _link(bot_name: str, count: int | None = None) -> str:
    if not bot_name:
        return ""
    start = newbie_offer.START if count is None else f"{newbie_offer.START}_{count}"
    return f"https://t.me/{bot_name}?start={start}"


async def offer_json(uow: Uow, user_id: int, now: datetime, bot_name: str) -> dict[str, Any] | None:
    """The Mini App's offer while the buyer has a discount of his own: the newbie's one as it was
    (services/newbie_offer.py), or a won one with its counts. `left` is in seconds from `now`."""
    mine = await own(uow, user_id, now)
    if mine is None:
        return None
    if not mine.won:
        return await newbie_offer.offer_json(uow, user_id, now, bot_name)
    deal = await deal_of(uow, mine.percent)
    options = [
        {"count": o.count, "price": o.price, "was": o.was, "hot": o.hot}
        | {"url": _link(bot_name, o.count)}
        for o in deal.options
    ]
    return {
        "percent": mine.percent,
        "left": max(0, int((mine.ends_at - now).total_seconds())),
        "won": True,
        "options": options if bot_name else [],
        "tip": deal.tip if deal.many else None,
        "videos_url": _link(bot_name),
    }
