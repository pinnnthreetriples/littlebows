from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.labels import ask
from shop_bot.handlers.context import Ctx, make_ctx, run, view
from shop_bot.handlers.ui import reply_hint
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import OrderCb, SysCb
from shop_bot.services.commands import bot_username
from shop_bot.services.entities import join_lines, labelled
from shop_bot.services.errors import Notice
from shop_bot.services.goods import goods_screen
from shop_bot.services.i18n import t
from shop_bot.services.live_screen import hint
from shop_bot.services.notify import STATUS_LABELS
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import usd
from shop_bot.services.promo import activate, active_promo, promo_label
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.shop import label

ORDERS_PER_PAGE = 10


class PromoState(StatesGroup):
    code = State()


async def user_or_fail(ctx: Ctx) -> User:
    user = await ctx.uow.users.get(ctx.user_id)
    if user is None:
        raise Notice(t("Нажмите /start, чтобы начать."))
    return user


@view("profile")
async def profile_view(ctx: Ctx) -> Rendered:
    user = await user_or_fail(ctx)
    uow = ctx.uow
    lines = [
        labelled(await label(uow, "label_name"), user.first_name or "—"),
        labelled(await label(uow, "label_id"), str(user.id)),
        labelled(await label(uow, "label_tag"), f"@{user.username}" if user.username else "—"),
        labelled(await label(uow, "label_profile_balance"), usd(user.balance_cents)),
        labelled(await label(uow, "label_purchases"), str(await uow.orders.count_for(user.id))),
    ]
    promo = await active_promo(uow, user.promo_code, user.id, ctx.now())
    if promo is not None:
        lines.append(labelled(await label(uow, "label_promo"), promo_label(promo)))
    tail, tail_entities = join_lines(lines)
    return await compose(
        uow,
        "profile",
        tail=tail,
        tail_entities=tail_entities,
        admin=ctx.edit_mode,
        admin_rows=await _label_rows(ctx) if ctx.edit_mode else None,
    )


async def _label_rows(ctx: Ctx) -> Rows:
    screen = await ctx.uow.screens.get("profile")
    return [
        admin_row(screen.id if screen else 0),
        [cb("🏷 «Имя:»", ask("label_name", "profile")), cb("🏷 «ID:»", ask("label_id", "profile"))],
        [
            cb("🏷 «Тег:»", ask("label_tag", "profile")),
            cb("🏷 «Баланс:»", ask("label_profile_balance", "profile")),
        ],
        [
            cb("🏷 «Покупок:»", ask("label_purchases", "profile")),
            cb("🏷 «Промокод»", ask("label_promo", "profile")),
        ],
    ]


@view("orders")
async def orders_view(ctx: Ctx) -> Rendered:
    pages = page_count(await ctx.uow.orders.count_all_for(ctx.user_id), ORDERS_PER_PAGE)
    page = min(max(ctx.arg, 1), pages)  # ctx.arg is the page number from the pager buttons
    offset = (page - 1) * ORDERS_PER_PAGE
    orders = await ctx.uow.orders.for_user(ctx.user_id, ORDERS_PER_PAGE, offset)
    rows = [
        [
            cb(
                f"№{o.id} · {o.created_at:%d.%m} · {o.product_name} · {usd(o.total_cents)}",
                OrderCb(order_id=o.id).pack(),
                look="orders",
            )
        ]
        for o in orders
    ]
    if pages > 1:
        prev_cb = SysCb(name="orders", arg=max(1, page - 1)).pack()
        next_cb = SysCb(name="orders", arg=min(pages, page + 1)).pack()
        rows.append(nav_row(page, pages, prev_cb, next_cb))
    tail = "" if orders else t("Заказов пока нет.")
    return await compose(ctx.uow, "orders", slots={"orders": rows}, tail=tail, admin=ctx.edit_mode)


async def on_order(query: CallbackQuery, callback_data: OrderCb, **data: object) -> None:
    ctx = make_ctx(query, data, callback_data.order_id)
    await run(query, ctx, "order")


@view("order")
async def order_view(ctx: Ctx) -> Rendered:
    order = await ctx.uow.orders.get(ctx.arg)
    if order is None or order.user_id != ctx.user_id:
        raise Notice(t("Заказ не найден."))
    status = STATUS_LABELS.get(order.status)
    lines = [
        t("Заказ №{id} от {date}", id=order.id, date=f"{order.created_at:%d.%m.%Y}"),
        t("Товар: {name}", name=order.product_name),
        t("Оплачено: {amount}", amount=usd(order.total_cents)),
        t("Статус: {status}", status=t(status) if status else order.status),
    ]
    if order.content and order.status != "cancelled":  # a refund takes the goods off the screen
        head = "\n".join([*lines, "", t("Ваш товар:")])
        return await goods_screen(ctx.uow, ctx.bot, order, "order", head, ctx.edit_mode)
    return await compose(ctx.uow, "order", tail="\n".join(lines), admin=ctx.edit_mode)


@view("promo")
async def promo_view(ctx: Ctx) -> Rendered:
    await ctx.state.set_state(PromoState.code)
    return await compose(ctx.uow, "promo", admin=ctx.edit_mode)


async def on_promo(message: Message, **data: object) -> None:
    ctx = make_ctx(message, data)
    await ctx.state.set_state(None)
    try:
        # Not cut: codes are at most CODE_MAX_LEN long, so a longer text simply matches none.
        promo = await activate(ctx.uow, await user_or_fail(ctx), message.text or "", ctx.now())
    except Notice as notice:
        another = t("Откройте «Активация промокода», чтобы ввести другой.")
        await reply_hint(message, f"{notice}\n{another}")
        return
    await run(message, ctx, "profile")
    done = t("Промокод {promo} активирован на следующую покупку.", promo=promo_label(promo))
    await hint(ctx.bot, ctx.user_id, done)


@view("referral")
async def referral_view(ctx: Ctx) -> Rendered:
    user = await user_or_fail(ctx)
    percent = await ctx.uow.settings.get_int("ref_percent")
    link = f"https://t.me/{await bot_username(ctx.bot)}?start=ref{user.id}"
    lines = [
        t("Ваша ссылка: {link}", link=link),
        t("Вы получаете {percent}% от каждой покупки приглашённых.", percent=percent),
        t("Приглашено: {count}", count=await ctx.uow.users.referrals_count(user.id)),
        t("Заработано: {amount}", amount=usd(user.ref_earned_cents)),
    ]
    return await compose(ctx.uow, "referral", tail="\n".join(lines), admin=ctx.edit_mode)


def register(router: Router) -> None:
    router.message.register(on_promo, PromoState.code, F.text)
    router.callback_query.register(on_order, OrderCb.filter())
