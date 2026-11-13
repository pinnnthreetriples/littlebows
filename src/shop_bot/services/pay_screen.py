"""The payment screen of a payable, built without a button press: the bot's own «Оплата» screen
(handlers/user/pay.py) and the Mini App's «buy tries» (webapp/api.py, which sends it to the chat)
show the same one."""

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services.checkout import method_is_on
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t
from shop_bot.services.payables import pay_arg, price_of
from shop_bot.services.price_text import price_head
from shop_bot.services.purchases import KINDS, quote_for
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

PAY = "pay"
NO_METHODS = mark("Оплата сейчас недоступна. Загляните позже.")
STARS_BUTTON, CRYPTO_BUTTON, CHECK_BUTTON = "sys:pay_stars", "sys:pay_crypto", "sys:pay_check"
FREE_BUTTON, PROMO_BUTTON, CLEAR_BUTTON = "sys:pay_free", "sys:promo_enter", "sys:promo_clear"


async def payment_screen(
    uow: Uow,
    config: Settings,
    stars_bot: Bot | None,
    user_id: int,
    kind_key: str,
    item: int,
    admin: bool = False,
) -> Rendered:
    """What `item` is, both prices (struck out and new ones under a promo code) and the ways to
    pay; a free item gets «🎁 Получить бесплатно» instead. A Notice when it cannot be bought."""
    kind = KINDS[kind_key]
    payable = await quote_for(uow, user_id, kind_key, item)
    price = await price_of(uow, user_id, payable)
    stars_on = await method_is_on(uow, config, "stars", stars_bot)
    crypto_on = await method_is_on(uow, config, "cryptobot", stars_bot)
    if not (stars_on or crypto_on or price.free):
        raise Notice(t(NO_METHODS))
    applied = price.discount.code is not None
    shown = {
        STARS_BUTTON: stars_on and not price.free,
        CRYPTO_BUTTON: crypto_on and not price.free,
        FREE_BUTTON: price.free,
        PROMO_BUTTON: not applied,
        CLEAR_BUTTON: applied,
    }
    head, entities = price_head(payable, price)
    return await compose(
        uow,
        PAY,
        arg=pay_arg(kind, item),
        head=f"{head}\n\n",
        head_entities=entities,
        hide=frozenset(action for action, on in shown.items() if not on),
        admin=admin,
    )
