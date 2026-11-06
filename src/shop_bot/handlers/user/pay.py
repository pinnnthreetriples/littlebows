"""The common payment flow, the same for every payable: the payment screen («⭐ Оплатить звёздами»,
«💲 Оплатить CryptoBot»), the invoice with its payment link, and «🔄 Проверить оплату».

Every button here carries `pay_arg(kind, item)`: which kind of goods and which item. A payable
opens its payment screen with `pay_screen` (see services/payables.py)."""

from shop_bot.db.models.invoices import Invoice
from shop_bot.handlers.context import Ctx, open_view, view
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.payments.errors import PaymentError
from shop_bot.services import throttle
from shop_bot.services.checkout import method_is_on, open_free, open_invoice, provider
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import check_crypto, deliver
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import minutes_left, utc_now
from shop_bot.services.payables import pay_arg, price_of, unpack_arg
from shop_bot.services.price_text import price_head
from shop_bot.services.pricing import usd
from shop_bot.services.purchases import KINDS, kind_by_code
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

PAY, INVOICE = "pay", "pay_invoice"
PAY_GO = "pay_go"
NOT_YET = mark("Оплата ещё не поступила. Если вы уже оплатили, подождите пару минут.")
NO_METHODS = mark("Оплата сейчас недоступна. Загляните позже.")
CLOSED = mark("Срок счёта истёк. Выберите способ оплаты ещё раз.")
SILENT = mark("Платёжная система не отвечает. Проверьте чуть позже.")
NOT_FOUND = mark("Счёт не найден. Создайте новый.")
OUTSIDE = mark("Эта кнопка работает только на экране счёта. Откройте оплату заново.")
STARS_BUTTON, CRYPTO_BUTTON, CHECK_BUTTON = "sys:pay_stars", "sys:pay_crypto", "sys:pay_check"
FREE_BUTTON, PROMO_BUTTON, CLEAR_BUTTON = "sys:pay_free", "sys:promo_enter", "sys:promo_clear"


def _minutes_word(n: int) -> str:
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "минут"
    return "минуту" if n % 10 == 1 else "минуты"


async def pay_screen(ctx: Ctx, kind_key: str, item: int) -> Rendered:
    """The payment screen of `item`: what it is, both prices (struck out and new ones under a
    promo code), and the ways to pay; a free item gets «🎁 Получить бесплатно» instead."""
    await ctx.state.set_state(None)
    kind = KINDS[kind_key]
    payable = await kind.quote(ctx.uow, item)
    price = await price_of(ctx.uow, ctx.user_id, payable)
    stars_on = await method_is_on(ctx.uow, ctx.config, "stars", ctx.stars_bot)
    crypto_on = await method_is_on(ctx.uow, ctx.config, "cryptobot", ctx.stars_bot)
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
        ctx.uow,
        PAY,
        arg=pay_arg(kind, item),
        head=f"{head}\n\n",
        head_entities=entities,
        hide=frozenset(action for action, on in shown.items() if not on),
        admin=ctx.edit_mode,
    )


def _price_text(invoice: Invoice) -> str:
    return f"⭐ {invoice.stars}" if invoice.method == "stars" else usd(invoice.cents)


async def invoice_screen(ctx: Ctx, invoice: Invoice) -> Rendered:
    """The price and the lifetime are the bot's; the instruction under them is the admin's text."""
    left = minutes_left(invoice, await ctx.uow.settings.get_int("invoice_minutes"))
    head = t(
        "Счёт: {price}.\nСчёт действует {left} {word}.",
        price=_price_text(invoice),
        left=left,
        word=_minutes_word(left),  # Russian plurals; other languages write «min»
    )
    arg = pay_arg(KINDS[invoice.kind], invoice.item)
    hide = frozenset() if invoice.method == "cryptobot" else frozenset({CHECK_BUTTON})
    rendered = await compose(
        ctx.uow, INVOICE, arg=arg, head=f"{head}\n\n", hide=hide, admin=ctx.edit_mode
    )
    rows = rebind(
        rendered.rows, SysCb(name=PAY_GO, arg=arg).pack(), callback=None, url=invoice.pay_url
    )
    check = SysCb(name="pay_check", arg=arg).pack()
    rendered.rows = rebind(rows, check, callback=SysCb(name="pay_check", arg=invoice.id).pack())
    return rendered


@view("pay_methods")
async def methods_view(ctx: Ctx) -> Rendered:
    code, item = unpack_arg(ctx.arg)
    return await pay_screen(ctx, kind_by_code(code).key, item)


@view("pay_back")
async def back_view(ctx: Ctx) -> Rendered:
    code, item = unpack_arg(ctx.arg)
    ctx.arg = item
    return await open_view(ctx, kind_by_code(code).back)


async def _pay(ctx: Ctx, method: str) -> Rendered:
    code, item = unpack_arg(ctx.arg)
    throttle.cooldown("pay_new", ctx.user_id)
    invoice = await open_invoice(
        ctx.uow, ctx.config, ctx.user_id, kind_by_code(code).key, item, method, ctx.stars_bot
    )
    return await invoice_screen(ctx, invoice)


@view("pay_free")
async def free_view(ctx: Ctx) -> Rendered:
    """A 100% promo code: the goods are given right away, once, without an invoice at a provider."""
    code, item = unpack_arg(ctx.arg)
    throttle.cooldown("pay_new", ctx.user_id)
    invoice = await open_free(ctx.uow, ctx.user_id, kind_by_code(code).key, item)
    await deliver(ctx.uow, invoice.id)  # a Notice here reaches the buyer; the job gives it later
    await ctx.uow.refresh(invoice)
    return await _goods(ctx, invoice)


@view("pay_stars")
async def stars_view(ctx: Ctx) -> Rendered:
    return await _pay(ctx, "stars")


@view("pay_crypto")
async def crypto_view(ctx: Ctx) -> Rendered:
    return await _pay(ctx, "cryptobot")


async def _reopen(ctx: Ctx, invoice: Invoice) -> Rendered:
    """The invoice is closed unpaid: back to the payment screen with a word about it."""
    screen = await pay_screen(ctx, invoice.kind, invoice.item)
    screen.toast = t(CLOSED)
    return screen


async def _goods(ctx: Ctx, invoice: Invoice) -> Rendered:
    """The goods' screen for a delivered invoice, shown here instead of sent as a message."""
    await ctx.uow.invoices.mark_announced(invoice.id, utc_now())
    await ctx.uow.commit()
    return await KINDS[invoice.kind].screen(ctx.uow, ctx.bot, invoice, ctx.edit_mode)


@view("pay_check")
async def check_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the invoice id. Asks CryptoBot, gives the goods when it is paid."""
    invoice = await ctx.uow.invoices.get(ctx.arg)
    if invoice is None or invoice.user_id != ctx.user_id:
        raise Notice(t(NOT_FOUND))
    if invoice.status in ("pending", "cancelled"):
        client = provider(ctx.config, invoice.method)
        if client is None:
            raise Notice(t(NOT_YET))
        throttle.cooldown("pay_check", ctx.user_id)
        try:
            done = await check_crypto(ctx.uow, client, invoice)
        except PaymentError as error:
            raise Notice(t(SILENT)) from error
        if done is None:
            raise Notice(t(NOT_YET))
    await ctx.uow.refresh(invoice)
    if invoice.status == "paid":
        await deliver(ctx.uow, invoice.id)  # a Notice here reaches the buyer as an alert
        await ctx.uow.refresh(invoice)
    if invoice.status == "delivered":
        return await _goods(ctx, invoice)
    return await _reopen(ctx, invoice)


@view(PAY_GO)
async def outside_the_invoice(_ctx: Ctx) -> Rendered:
    """This button only works on the invoice screen, which fills it in."""
    raise Notice(t(OUTSIDE))
