"""The payment flow in Discord: the same payment screen as Telegram's (services/pay_screen.py)
with one way to pay, crypto through Heleket, dollars only; a free checkout at a 100% promo code;
the promo code typed in a form; the invoice with its link button and «🔄 Проверить оплату».

What is paid is delivered by services/fulfil.py exactly as for Telegram, and the goods arrive in
the buyer's direct messages (services/messenger.py): the button here only answers that the order
is on its way. Every button carries `pay_arg(kind, item)`, like Telegram's."""

from collections.abc import Awaitable, Callable
from functools import wraps

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import ModalInput, ModalSpec, Notice, Reply
from shop_bot.discord_ui.views.registry import DVIEWS, dmodal, dview
from shop_bot.payments.errors import PaymentError
from shop_bot.services import throttle
from shop_bot.services.checkout import METHODS, open_free, open_invoice, provider
from shop_bot.services.errors import Notice as Refusal
from shop_bot.services.fulfil import check_crypto, deliver
from shop_bot.services.i18n import mark, t
from shop_bot.services.lifetime import utc_now
from shop_bot.services.pay_screen import (
    CLOSED,
    NOT_FOUND,
    NOT_YET,
    OUTSIDE,
    PAY_GO,
    SILENT,
    invoice_screen,
    payment_screen,
)
from shop_bot.services.payables import unpack_arg
from shop_bot.services.promo import apply
from shop_bot.services.purchases import kind_by_code
from shop_bot.services.screens import compose

PROMO_FORM = "promo_code"
PROMO_TITLE = mark("Промокод")
PROMO_LABEL = mark("Введите промокод")
PROMO_MAX = 32  # services/promo.py: codes are at most 32 characters long
ON_ITS_WAY = mark(
    "✅ Оплата принята. Заказ придёт вам в личные сообщения в течение минуты. "
    "Если его нет, откройте личные сообщения от участников сервера."
)
# The screen «⬅️ Назад» opens after the payment screen, by the kind of goods. The games are
# not in Discord yet, so the tries go back to their own list.
BACK = {"game_tries": "tries"}

View = Callable[[Ctx], Awaitable[Reply]]


def _refusals(view: View) -> View:
    """A refusal of the shop (services.errors.Notice) is a private answer, as in Telegram."""

    @wraps(view)
    async def guarded(ctx: Ctx) -> Reply:
        try:
            return await view(ctx)
        except Refusal as refusal:
            return Notice(str(refusal))

    return guarded


async def open_payment(ctx: Ctx, kind_key: str, item: int) -> Reply:
    """The payment screen of `item`; a Notice when it cannot be bought or paid for now."""
    if ctx.config is None:
        return Notice(t(METHODS["heleket"][1]))
    try:
        return await payment_screen(
            ctx.uow, ctx.config, None, ctx.user.id, kind_key, item, platform="dc"
        )
    except Refusal as refusal:
        return Notice(str(refusal))


@dview("pay_methods")
@_refusals
async def methods_view(ctx: Ctx) -> Reply:
    code, item = unpack_arg(ctx.arg)
    return await open_payment(ctx, kind_by_code(code).key, item)


@dview("pay_back")
@_refusals
async def back_view(ctx: Ctx) -> Reply:
    code, item = unpack_arg(ctx.arg)
    kind = kind_by_code(code)
    target = DVIEWS.get(BACK.get(kind.key, kind.back))
    ctx.arg = item
    return await target(ctx) if target is not None else await compose(ctx.uow, "main")


@dview("pay_heleket")
@_refusals
async def heleket_view(ctx: Ctx) -> Reply:
    """An invoice at Heleket; a second press shows the same one (services/checkout.py)."""
    code, item = unpack_arg(ctx.arg)
    if ctx.config is None:
        return Notice(t(METHODS["heleket"][1]))
    throttle.cooldown("pay_new", ctx.user.id)
    invoice = await open_invoice(
        ctx.uow, ctx.config, ctx.user.id, kind_by_code(code).key, item, "heleket"
    )
    return await invoice_screen(ctx.uow, invoice)


@dview("pay_free")
@_refusals
async def free_view(ctx: Ctx) -> Reply:
    """A 100% promo code: the goods are given right away, once, without an invoice at a provider."""
    code, item = unpack_arg(ctx.arg)
    throttle.cooldown("pay_new", ctx.user.id)
    invoice = await open_free(ctx.uow, ctx.user.id, kind_by_code(code).key, item)
    await deliver(ctx.uow, invoice.id)  # a Notice here reaches the buyer; the job gives it later
    return Notice(t(ON_ITS_WAY))


@dview("pay_check")
@_refusals
async def check_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the invoice id. Asks the provider, gives the goods when it is paid."""
    invoice = await ctx.uow.invoices.get(ctx.arg)
    if invoice is None or invoice.user_id != ctx.user.id or ctx.config is None:
        return Notice(t(NOT_FOUND))
    if invoice.status in ("pending", "cancelled"):
        client = provider(ctx.config, invoice.method)
        if client is None:
            return Notice(t(NOT_YET))
        throttle.cooldown("pay_check", ctx.user.id)
        try:
            done = await check_crypto(ctx.uow, client, invoice)
        except PaymentError:
            return Notice(t(SILENT))
        if done in (None, "unknown"):
            return Notice(t(NOT_YET))
    await ctx.uow.refresh(invoice)
    if invoice.status == "paid":
        await deliver(ctx.uow, invoice.id)  # a Notice here reaches the buyer; the job retries
        await ctx.uow.refresh(invoice)
    if invoice.status in ("paid", "delivered", "delivering"):
        return Notice(t(ON_ITS_WAY))
    return Notice(t(CLOSED))


@dview(PAY_GO)
async def outside_the_invoice(_ctx: Ctx) -> Reply:
    """The link button is a link: a pressed one is a stale message."""
    return Notice(t(OUTSIDE))


@dview("promo_enter")
@_refusals
async def promo_enter_view(ctx: Ctx) -> Reply:
    kind_by_code(unpack_arg(ctx.arg)[0])  # a refusal when pressed outside a payment screen
    field = ModalInput("code", t(PROMO_LABEL), min_length=1, max_length=PROMO_MAX)
    return ModalSpec(t(PROMO_TITLE), PROMO_FORM, (field,), arg=ctx.arg)


@dmodal(PROMO_FORM)
async def promo_submit(ctx: Ctx, values: dict[str, str]) -> Reply:
    """`ctx.arg` is the payment screen's argument: the screen comes back with the new prices."""
    code, item = unpack_arg(ctx.arg)
    try:
        kind = kind_by_code(code)
        await apply(ctx.uow, ctx.user.id, values.get("code", ""), kind.key, utc_now())
    except Refusal as refusal:
        return Notice(str(refusal))
    return await open_payment(ctx, kind.key, item)


@dview("promo_clear")
@_refusals
async def promo_clear_view(ctx: Ctx) -> Reply:
    code, item = unpack_arg(ctx.arg)
    kind = kind_by_code(code)
    await ctx.uow.users.clear_promo(ctx.user.id)
    await ctx.uow.commit()
    return await open_payment(ctx, kind.key, item)
