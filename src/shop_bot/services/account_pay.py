"""«Со счёта» on the bot's screens: the first way to pay on the tries' payment screen (pay_screen.py) and
the screen that asks once more before it takes the stars. What it takes and from whom: games/tries_for_stars.py.

The button «Купить» carries the pack, the price the player was shown and a number of the screen's own.
So a second press of it, or the same update sent again by Telegram, is the same purchase and takes
nothing more, while the next purchase, agreed to on a new screen, goes through at once."""

import secrets
from dataclasses import replace

from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games.profile import joined, line
from shop_bot.services.games.tries import KIND, quote
from shop_bot.services.games.tries_for_stars import OFF, AccountOff, offered
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import own_price, pay_arg, price_of
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

WAYS, CONFIRM = "pay_tries", "pay_account"  # the screens
BUTTON, BUY = "pay_account", "pay_account_buy"  # the actions of their buttons
LABEL_SHORT = mark("{label} · не хватает {count} ⭐")
SHORT = mark("Не хватает {count} ⭐. Выбери набор поменьше или другой способ оплаты.")
TAKE = mark("Спишем со счёта: {count} ⭐")
LEFT = mark("Останется: {count} ⭐")
NO_DISCOUNT = mark("Скидка и промокод со счёта не действуют.")
# In one number of a button, below 2**63: the tries of a pack, its price (100 tries at the dearest are
# 10**7 stars), the number of the screen.
COUNTS, PRICES, SCREENS = 10**3, 10**8, 9 * 10**7


def _agreed(count: int, stars: int) -> int:
    return (secrets.randbelow(SCREENS) * PRICES + stars) * COUNTS + count


def agreed(arg: int) -> tuple[int, int]:
    """(tries, price) of a press on «Купить»."""
    rest, count = divmod(arg, COUNTS)
    return count, rest % PRICES


async def _after(uow: Uow, user_id: int, count: int) -> tuple[int, int]:
    """(the pack's price, what it leaves on the account: below zero when it is short)."""
    user = await uow.users.get(user_id)
    stars = own_price(await quote(uow, count)).stars
    return stars, (user.game_stars if user else 0) - stars


async def told_short(uow: Uow, user_id: int, count: int, screen: Rendered) -> Rendered:
    """The payment screen with its button «Со счёта» plain, and with what is missing, when the player
    has too few stars: he sees how far it is, and the press only says the same."""
    _, left = await _after(uow, user_id, count)
    if left < 0:
        pressed = SysCb(name=BUTTON, arg=pay_arg(KIND, count)).pack()
        screen.rows = [
            [
                replace(b, text=t(LABEL_SHORT, label=b.text, count=-left), style=None)
                if b.callback == pressed
                else b
                for b in row
            ]
            for row in screen.rows
        ]
    return screen


async def confirm_screen(uow: Uow, user_id: int, count: int, admin: bool = False) -> Rendered:
    """What is taken and what is left. A Notice when the account does not pay here or is short."""
    if not await offered(uow, user_id):
        raise AccountOff(t(OFF))
    stars, left = await _after(uow, user_id, count)
    if left < 0:
        raise Notice(t(SHORT, count=-left))
    payable = await quote(uow, count)
    told = [line(TAKE, count=stars), line(LEFT, count=left)]
    if (await price_of(uow, user_id, payable)).stars < stars:
        told.append(line(NO_DISCOUNT))
    head, entities = joined([(payable.title, []), joined(told, "\n")], "\n\n")
    arg = pay_arg(KIND, count)
    screen = await compose(
        uow, CONFIRM, arg=arg, head=f"{head}\n\n", head_entities=entities, admin=admin
    )
    pressed = SysCb(name=BUY, arg=arg).pack()
    mine = SysCb(name=BUY, arg=_agreed(count, stars)).pack()
    screen.rows = rebind(screen.rows, pressed, callback=mine)
    return screen
