"""The payment screen of a payable, built without a button press: the bot's own «Оплата» screen
(handlers/user/pay.py) and the Mini App's «buy tries» (webapp/api.py, which sends it to the chat)
show the same one; so does the invoice screen."""

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.db.models.invoices import CRYPTO_METHODS, Invoice
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services import account_pay
from shop_bot.services.checkout import method_is_on
from shop_bot.services.errors import Notice
from shop_bot.services.games import tries
from shop_bot.services.games.tries_for_stars import offered
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import minutes_left
from shop_bot.services.payables import pay_arg, price_of
from shop_bot.services.price_text import price_head
from shop_bot.services.pricing import usd
from shop_bot.services.promo import SCOPES
from shop_bot.services.purchases import KINDS, quote_for
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

PAY = "pay"
INVOICE = "pay_invoice"
PAY_GO = "pay_go"
NO_METHODS = mark("Оплата сейчас недоступна. Загляни позже.")
STARS_BUTTON, CRYPTO_BUTTON, CHECK_BUTTON = "sys:pay_stars", "sys:pay_crypto", "sys:pay_check"
ACCOUNT_BUTTON = f"sys:{account_pay.BUTTON}"
FREE_BUTTON, PROMO_BUTTON, CLEAR_BUTTON = "sys:pay_free", "sys:promo_enter", "sys:promo_clear"
NOT_YET = mark("Оплата ещё не поступила. Если оплата уже прошла, подожди пару минут.")
CLOSED = mark("Срок счёта истёк. Выбери способ оплаты ещё раз.")
SILENT = mark("Платёжная система не отвечает. Проверь чуть позже.")
NOT_FOUND = mark("Счёт не найден. Создай новый.")
OUTSIDE = mark("Эта кнопка работает только на экране счёта. Открой оплату заново.")


async def payment_screen(
    uow: Uow,
    config: Settings,
    stars_bot: Bot | None,
    user_id: int,
    kind_key: str,
    item: int,
    admin: bool = False,
) -> Rendered:
    """What `item` is, its prices (struck out and new ones under a promo code) and the ways to
    pay; a free item gets «🎁 Получить бесплатно» instead. The tries have a screen of their own, with
    one way more, the player's account. A Notice when it cannot be bought."""
    kind = KINDS[kind_key]
    payable = await quote_for(uow, user_id, kind_key, item)
    price = await price_of(uow, user_id, payable)
    stars_on = await method_is_on(uow, config, "stars", stars_bot)
    crypto_on = await method_is_on(uow, config, "cryptobot", stars_bot)
    of_tries = kind_key == tries.KEY
    account_on = of_tries and not price.free and await offered(uow, user_id)
    if not (stars_on or crypto_on or price.free or account_on):
        raise Notice(t(NO_METHODS))
    # A typed code can be removed; the personal discount cannot, but a bigger code can be typed.
    applied = price.discount.code is not None and not price.discount.personal
    shown = {
        ACCOUNT_BUTTON: account_on,
        STARS_BUTTON: stars_on and not price.free,
        CRYPTO_BUTTON: crypto_on and not price.free,
        FREE_BUTTON: price.free,
        PROMO_BUTTON: not applied and kind.key in SCOPES,  # no promo codes on a limited edition
        CLEAR_BUTTON: applied,
    }
    head, entities = price_head(payable, price)
    screen = await compose(
        uow,
        account_pay.WAYS if of_tries else PAY,
        arg=pay_arg(kind, item),
        head=f"{head}\n\n",
        head_entities=entities,
        hide=frozenset(action for action, on in shown.items() if not on),
        admin=admin,
    )
    return await account_pay.told_short(uow, user_id, item, screen) if account_on else screen


def _minutes_word(n: int) -> str:
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "минут"
    return "минуту" if n % 10 == 1 else "минуты"


async def invoice_screen(uow: Uow, invoice: Invoice, admin: bool = False) -> Rendered:
    """The price and the lifetime are the bot's; the instruction under them is the admin's text."""
    left = minutes_left(invoice, await uow.settings.get_int("invoice_minutes"))
    price = f"⭐ {invoice.stars}" if invoice.method == "stars" else usd(invoice.cents)
    head = t(
        "Счёт: {price}.\nСчёт действует {left} {word}.",
        price=price,
        left=left,
        word=_minutes_word(left),  # Russian plurals; other languages write «min»
    )
    arg = pay_arg(KINDS[invoice.kind], invoice.item)
    hide = frozenset() if invoice.method in CRYPTO_METHODS else frozenset({CHECK_BUTTON})
    rendered = await compose(uow, INVOICE, arg=arg, head=f"{head}\n\n", hide=hide, admin=admin)
    rows = rebind(
        rendered.rows, SysCb(name=PAY_GO, arg=arg).pack(), callback=None, url=invoice.pay_url
    )
    check = SysCb(name="pay_check", arg=arg).pack()
    rendered.rows = rebind(rows, check, callback=SysCb(name="pay_check", arg=invoice.id).pack())
    return rendered
