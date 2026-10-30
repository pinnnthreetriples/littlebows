import asyncio

from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.catalog import current_product
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.entities import join_lines, labelled
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import product_text, t
from shop_bot.services.notify import order_to_admins, referral_paid
from shop_bot.services.pricing import usd
from shop_bot.services.promo import promo_label
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.shop import PriceChanged, buy, in_stock, label, quote_for

_confirm_lock = asyncio.Lock()


async def _take_confirmation(ctx: Ctx, product_id: int) -> dict:
    """Returns the confirmation the buyer saw: the product and the total to pay."""
    async with _confirm_lock:
        shown = await ctx.get("confirm")
        if not isinstance(shown, dict) or shown.get("product") != product_id:
            raise Notice(t("Откройте товар и нажмите «Купить» ещё раз."))
        await ctx.put(confirm=None)
        return shown


async def _user(ctx: Ctx):
    user = await ctx.uow.users.get(ctx.user_id)
    if user is None:
        raise Notice(t("Нажмите /start, чтобы начать."))
    return user


@view("buy")
async def confirm_view(ctx: Ctx) -> Rendered:
    return await _confirmation(ctx)


async def _confirmation(ctx: Ctx, notice: str = "") -> Rendered:
    product = await current_product(ctx)
    if not await in_stock(ctx.uow, product):
        raise Notice(t("Товар закончился. Загляните позже."))
    user = await _user(ctx)
    quote, promo = await quote_for(ctx.uow, user, product, ctx.now())
    await ctx.put(product_id=product.id, confirm={"product": product.id, "total": quote.total})
    uow = ctx.uow
    lines = [(notice, [])] if notice else []
    lines += [
        labelled(await label(uow, "label_product"), *product_text(product, "name")),
        labelled(await label(uow, "price_label"), usd(quote.price)),
    ]
    if promo is not None:
        line = t(
            "Промокод {promo}: −{discount}", promo=promo_label(promo), discount=usd(quote.discount)
        )
        lines.append((line, []))
    lines += [
        labelled(await label(uow, "label_total"), usd(quote.total)),
        labelled(await label(uow, "label_balance"), usd(user.balance_cents)),
    ]
    if user.balance_cents < quote.total:
        short = usd(quote.total - user.balance_cents)
        top_up = t("{short} — пополните баланс.", short=short)
        lines.append(labelled(await label(uow, "label_short"), top_up))
    tail, tail_entities = join_lines(lines)
    return await compose(
        uow,
        "confirm",
        arg=product.id,
        tail=tail,
        tail_entities=tail_entities,
        admin=ctx.edit_mode,
        admin_rows=await _label_rows(ctx, product.id) if ctx.edit_mode else None,
    )


async def _label_rows(ctx: Ctx, product_id: int) -> Rows:
    def ask(key: str) -> str:
        value = f"{key}.buy"
        return AdmCb(section="products", action="cardask", item_id=product_id, value=value).pack()

    screen = await ctx.uow.screens.get("confirm")
    return [
        admin_row(screen.id if screen else 0),
        [cb("🏷 «Товар:»", ask("label_product")), cb("🏷 «Цена:»", ask("price_label"))],
        [cb("🏷 «К оплате:»", ask("label_total")), cb("🏷 «Ваш баланс:»", ask("label_balance"))],
        [cb("🏷 «Не хватает»", ask("label_short"))],
    ]


@view("pay_balance")
async def pay_balance(ctx: Ctx) -> Rendered:
    product = await current_product(ctx)
    shown = await _take_confirmation(ctx, product.id)
    try:
        order = await buy(ctx.uow, ctx.user_id, product.id, ctx.now(), shown["total"])
    except PriceChanged:
        return await _confirmation(ctx, t("Цена изменилась, проверьте сумму."))
    except Notice:
        await ctx.put(confirm=shown)
        raise
    await order_to_admins(ctx.bot, ctx.config, ctx.uow, order)
    await referral_paid(ctx.bot, ctx.uow, order)
    if order.content:
        head = t("Заказ №{id}. Ваш товар:", id=order.id)
        return await goods_screen(ctx.uow, ctx.bot, order, "bought", head, ctx.edit_mode)
    tail = t("Заказ №{id} принят. Менеджер выдаст товар и напишет вам.", id=order.id)
    return await compose(ctx.uow, "bought", tail=tail, admin=ctx.edit_mode)
