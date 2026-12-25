"""A "payable" is anything with a price in Stars and a price in dollars that one invoice pays for.

To sell something new through the common payment flow (the screen with «⭐ Оплатить звёздами» and
«💲 Оплатить CryptoBot», the invoices, the delivery that happens exactly once):
1. write a `Kind` (see services/videos.py `KIND`): how to price an item, how to give it, what the
   buyer sees afterwards, where «⬅️ Назад» goes;
2. add it to `KINDS` in services/purchases.py with the next free `code`;
3. open its payment screen with `handlers.user.pay.pay_screen(ctx, kind, item)`.

A promo-code discount goes through `discount_for`, the one place that both the payment screen and
the invoice ask: it returns the percent that is taken off BOTH prices. The buyer's personal
discounts (the newbie's, services/personal_discount.py, and the ones won in a game,
services/game_discount.py) are applied there too, without a code typed; none of them adds up
with another or with a typed code: the biggest one is taken. A promo code works for a kind
when the kind's `key` is one of the scopes in services/promo.py `SCOPES`: that is all a new kind
declares to take promo codes (the 100% case is handled by services/checkout.py `open_free`)."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import datetime

from aiogram import Bot
from aiogram.types import MessageEntity

from shop_bot.db.models.invoices import Invoice
from shop_bot.repos.uow import Uow
from shop_bot.services.game_discount import own
from shop_bot.services.lifetime import utc_now
from shop_bot.services.promo import discount_of
from shop_bot.services.render import Rendered

ITEM_SPAN = 10**12  # an item id or count below this fits next to the kind's code in one number


@dataclass(frozen=True)
class Payable:
    kind: str
    item: int
    title: str  # in the buyer's language: the invoice's title and the payment screen's line
    description: str
    cents: int  # the price in US cents, before any discount
    stars: int  # the price in Telegram Stars, before any discount
    # The item's own percent off (a pack of tries): it does not add up with a code or a personal
    # discount, the bigger one is taken. `most_off`: any code or discount takes off no more than
    # this, but the code of 100%; `may_be_free`: False when that one does not give the item.
    own_off: int = 0
    most_off: int = 100
    may_be_free: bool = True
    # The item's own text under the prices on the payment screen (a tariff's description).
    details: str = ""
    details_entities: tuple[MessageEntity, ...] = ()


@dataclass(frozen=True)
class Discount:
    percent: int = 0
    code: str | None = None
    ends_at: datetime | None = None  # UTC: set for the personal discount, which is never typed

    @property
    def personal(self) -> bool:
        return self.ends_at is not None


@dataclass(frozen=True)
class Price:
    cents: int  # what CryptoBot asks, after the discount
    stars: int  # what Telegram asks, after the discount
    discount: Discount
    percent: int = 0  # what is off in all: the discount's, or the item's own (`own_off`)

    @property
    def free(self) -> bool:
        """A 100% promo code: nothing to pay, the goods are given without an invoice."""
        return self.discount.code is not None and self.discount.percent >= 100


@dataclass(frozen=True)
class Kind:
    code: int  # never reused: it travels inside button data
    key: str
    # The item as a Payable, or a Notice for the buyer when it cannot be bought now.
    quote: Callable[[Uow, int], Awaitable[Payable]]
    # Gives the paid goods inside the caller's transaction (committed by the caller, rolled back
    # on a Notice or an error); returns the order it made, if any.
    deliver: Callable[[Uow, Invoice], Awaitable[int | None]]
    # What the buyer sees once it is given: (uow, bot, invoice, admin edit mode) -> screen.
    screen: Callable[[Uow, Bot, Invoice, bool], Awaitable[Rendered]]
    back: str  # the view «⬅️ Назад» opens; it gets the item as its argument
    check: Callable[[Uow, int, int], Awaitable[None]] | None = None
    # Goods that run out (services/premium_hold.py) hold a copy for the buyer before the money
    # comes: Stars call `reserve` at pre-checkout, crypto when the invoice is opened. It returns
    # why the copy cannot be held (a message to translate), None once it is held; it commits.
    reserve: Callable[[Uow, Invoice], Awaitable[str | None]] | None = None
    # Gives the held copy back: the invoice failed at the provider, or was refunded unsold.
    release: Callable[[Uow, Invoice], Awaitable[None]] | None = None
    # Minutes a crypto invoice of this kind lives, instead of the setting `invoice_minutes`.
    lifetime: Callable[[Uow], Awaitable[int]] | None = None


def pay_arg(kind: Kind, item: int) -> int:
    """The kind and the item in the one number a button carries."""
    return kind.code * ITEM_SPAN + item


def unpack_arg(arg: int) -> tuple[int, int]:
    return divmod(arg, ITEM_SPAN)


def take_off(amount: int, percent: int) -> int:
    return amount - amount * percent // 100


async def discount_for(uow: Uow, user_id: int, payable: Payable) -> Discount:
    """THE place for a promo code: the buyer's discount for this item, the bigger of the typed code
    and the buyer's own discount (on a tie his own, which ends soon: the code stays)."""
    now = utc_now()
    percent, code = await discount_of(uow, user_id, payable.kind, now)
    mine = await own(uow, user_id, now, payable.kind)
    if mine is not None and mine.percent >= percent:
        return Discount(mine.percent, mine.code, mine.ends_at)
    return Discount(percent, code)


def price_with(payable: Payable, discount: Discount) -> Price:
    """The item's price for a buyer with `discount`, cut to what the item allows: used only when it
    is better than the item's own, else a code stays for another purchase."""
    if discount.percent >= 100:
        discount = discount if payable.may_be_free else Discount()
    elif discount.percent > payable.most_off:
        discount = replace(discount, percent=payable.most_off)
    if discount.percent <= payable.own_off:
        discount = Discount()
    percent = max(payable.own_off, discount.percent)
    cents, stars = take_off(payable.cents, percent), take_off(payable.stars, percent)
    return Price(cents, stars, discount, percent)


def own_price(payable: Payable) -> Price:
    """The item's price without the buyer's codes and discounts."""
    return price_with(payable, Discount())


async def price_of(uow: Uow, user_id: int, payable: Payable) -> Price:
    return price_with(payable, await discount_for(uow, user_id, payable))
