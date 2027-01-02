"""The common payment flow, the same for every payable: the payment screen («⭐ Оплатить звёздами»,
«💲 Оплатить CryptoBot»), the invoice with its payment link, and «🔄 Проверить оплату».

Every button here carries `pay_arg(kind, item)`: which kind of goods and which item. A payable
opens its payment screen with `pay_screen` (see services/payables.py)."""

from shop_bot.db.models.invoices import Invoice
from shop_bot.handlers.context import Ctx, open_view, view
from shop_bot.handlers.user.closed import closed_screen
from shop_bot.payments.errors import PaymentError
from shop_bot.services import places, throttle
from shop_bot.services.checkout import open_free, open_invoice, provider
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import check_crypto, deliver, telling
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.pay_screen import (
    CLOSED,
    NOT_FOUND,
    NOT_YET,
    OUTSIDE,
    PAY_GO,
    SILENT,
    payment_screen,
)
from shop_bot.services.pay_screen import invoice_screen as build_invoice_screen
from shop_bot.services.payables import unpack_arg
from shop_bot.services.purchases import KINDS, kind_by_code
from shop_bot.services.render import Rendered
from shop_bot.services.web_scope import in_web


async def pay_screen(ctx: Ctx, kind_key: str, item: int) -> Rendered:
    """The payment screen of `item` (services/pay_screen.py). An open input (a typed count or
    promo code) is closed only once the screen is built: after a refusal it takes a new answer.
    What is spent in the game is not sold while the game is closed."""
    if closed := await closed_screen(ctx, kind_key):
        return closed
    screen = await payment_screen(
        ctx.uow, ctx.config, ctx.stars_bot, ctx.user_id, kind_key, item, ctx.edit_mode
    )
    await ctx.state.set_state(None)
    return screen


async def invoice_screen(ctx: Ctx, invoice: Invoice) -> Rendered:
    return await build_invoice_screen(ctx.uow, invoice, ctx.edit_mode)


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
    kind_key = kind_by_code(code).key
    if closed := await closed_screen(ctx, kind_key):
        return closed
    throttle.cooldown("pay_new", ctx.user_id)
    invoice = await open_invoice(
        *(ctx.uow, ctx.config, ctx.user_id, kind_key, item, method, ctx.stars_bot),
        place=places.SITE if in_web() else places.BOT,
    )
    return await invoice_screen(ctx, invoice)


@view("pay_free")
async def free_view(ctx: Ctx) -> Rendered:
    """A 100% promo code: the goods are given right away, once, without an invoice at a provider."""
    code, item = unpack_arg(ctx.arg)
    kind_key = kind_by_code(code).key
    if closed := await closed_screen(ctx, kind_key):
        return closed
    throttle.cooldown("pay_new", ctx.user_id)
    invoice = await open_free(ctx.uow, ctx.user_id, kind_key, item)
    with telling(invoice.id):  # shown here: the job does not send it meanwhile
        # A Notice here reaches the buyer; the job gives it later.
        await deliver(ctx.uow, invoice.id)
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
    # Built first: when it cannot be built the invoice stays unannounced, and the job sends it.
    screen = await KINDS[invoice.kind].screen(ctx.uow, ctx.bot, invoice, ctx.edit_mode)
    await ctx.uow.invoices.mark_announced(invoice.id, utc_now())
    await ctx.uow.commit()
    return screen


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
            done = await check_crypto(ctx.uow, client, invoice, config=ctx.config)
        except PaymentError as error:
            raise Notice(t(SILENT)) from error
        if done in (None, "unknown"):
            raise Notice(t(NOT_YET))
    await ctx.uow.refresh(invoice)
    with telling(invoice.id):  # shown here: the job does not send it meanwhile
        if invoice.status == "paid":
            await deliver(ctx.uow, invoice.id)  # a Notice here reaches the buyer as an alert
            await ctx.uow.refresh(invoice)
        if invoice.status in ("delivered", "delivering"):
            return await _goods(ctx, invoice)
    return await _reopen(ctx, invoice)


@view(PAY_GO)
async def outside_the_invoice(_ctx: Ctx) -> Rendered:
    """This button only works on the invoice screen, which fills it in."""
    raise Notice(t(OUTSIDE))
