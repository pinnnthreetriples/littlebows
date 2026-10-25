from typing import cast

from aiogram import F, Router
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, Message

from shop_bot.db.models.shop import TopUp
from shop_bot.handlers.context import Ctx, make_ctx, open_view, run, view
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, AmountCb, SysCb, TopUpMethod
from shop_bot.payments.errors import PaymentError
from shop_bot.services import throttle
from shop_bot.services.errors import Notice
from shop_bot.services.money import money
from shop_bot.services.notify import topup_credited, topup_underpaid
from shop_bot.services.pricing import CENTS, parse_amounts, parse_money, usd
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.topup import (
    check_amount,
    ensure_available,
    minutes_left,
    new_topup,
    poll_topup,
    provider,
)

SOON = "Этот способ появится совсем скоро. Пока пополните криптовалютой или через CryptoBot."
NOT_YET = "Оплата ещё не поступила. Если вы уже оплатили, подождите пару минут."
EXPIRED = "Срок действия счёта истёк. Создайте новый — это займёт секунду."


class TopUpState(StatesGroup):
    amount = State()


@view("topup_crypto")
async def crypto_amounts(ctx: Ctx) -> Rendered:
    return await amount_view(ctx, "crypto")


@view("topup_cryptobot")
async def cryptobot_amounts(ctx: Ctx) -> Rendered:
    return await amount_view(ctx, "cryptobot")


@view("topup_stars")
async def stars_amounts(ctx: Ctx) -> Rendered:
    return await amount_view(ctx, "stars")


async def amount_view(ctx: Ctx, method: TopUpMethod) -> Rendered:
    await ensure_available(ctx.uow, ctx.config, method, ctx.stars_bot)
    await ctx.state.set_state(TopUpState.amount)
    await ctx.put(topup_method=method)
    amounts = parse_amounts(await ctx.uow.settings.get("topup_amounts"))
    fmt = await money(ctx.uow)
    buttons = [
        cb(fmt(a * CENTS), AmountCb(cents=a * CENTS, method=method).pack(), look="amounts")
        for a in amounts
    ]
    rows = [buttons[i : i + 2] for i in range(0, len(buttons), 2)]
    minimum = await ctx.uow.settings.get_int("topup_min_usd") * CENTS
    return await compose(
        ctx.uow,
        "topup_amount",
        slots={"amounts": rows},
        tail=f"Минимум {fmt(minimum)}. Сумма в долларах, например 15 или 7.5.",
        admin=ctx.edit_mode,
        admin_rows=await _amount_admin_rows(ctx, minimum) if ctx.edit_mode else None,
    )


async def _amount_admin_rows(ctx: Ctx, minimum: int) -> Rows:
    """The minimum and the amount buttons are settings; the admin changes them right here."""

    def edit(key: str) -> str:
        return AdmCb(section="settings", action="edit", value=key).pack()

    screen = await ctx.uow.screens.get("topup_amount")
    return [
        admin_row(screen.id if screen else 0),
        [cb(f"✏️ Минимум: {usd(minimum)}", edit("topup_min_usd"))],
        [cb("✏️ Суммы на кнопках", edit("topup_amounts"))],
    ]


@view("topup_sbp")
async def coming_soon(_ctx: Ctx) -> Rendered:
    raise Notice(SOON)


def _minutes_word(n: int) -> str:
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "минут"
    return "минуту" if n % 10 == 1 else "минуты"


async def expired_screen(ctx: Ctx, topup: TopUp) -> Rendered:
    """The invoice is dead: one tap makes a new one for the same amount and method."""
    rendered = await compose(ctx.uow, "topup_amount", body=("", []), tail=EXPIRED)
    again = AmountCb(cents=topup.amount_cents, method=cast(TopUpMethod, topup.method))
    rendered.rows = [
        [cb("🔁 Создать новый счёт", again.pack(), look="pay_new")],
        [cb("⬅️ Другой способ", SysCb(name="topup").pack(), look="pay_back")],
    ]
    return rendered


async def invoice_screen(ctx: Ctx, topup: TopUp) -> Rendered:
    fmt = await money(ctx.uow)
    stars = f" — {topup.stars:,} ⭐".replace(",", " ") if topup.stars else ""
    validity = ""
    if topup.method != "stars":
        left = minutes_left(topup, await ctx.uow.settings.get_int("invoice_minutes"))
        validity = f"Счёт действует {left} {_minutes_word(left)}.\n"
    rendered = await compose(
        ctx.uow,
        "topup_amount",
        body=("", []),
        tail=(
            f"Счёт на {fmt(topup.amount_cents)}{stars}.\n{validity}"
            "После оплаты нажмите «Проверить оплату» — баланс пополнится автоматически."
        ),
    )
    rendered.rows = [
        [BtnSpec("💳 Перейти к оплате", url=topup.pay_url, look="pay_go")],
        [
            cb(
                "🔄 Проверить оплату",
                SysCb(name="check_topup", arg=topup.id).pack(),
                look="pay_check",
            )
        ],
        [cb("⬅️ Другой способ", SysCb(name="topup").pack(), look="pay_back")],
    ]
    return rendered


async def _create(ctx: Ctx, amount: int) -> Rendered:
    await check_amount(ctx.uow, amount)
    throttle.cooldown("topup_new", ctx.user_id)
    method = await ctx.get("topup_method", "crypto")
    await ctx.state.set_state(None)
    topup = await new_topup(ctx.uow, ctx.config, ctx.user_id, amount, method, ctx.stars_bot)
    return await invoice_screen(ctx, topup)


async def on_amount(query: CallbackQuery, callback_data: AmountCb, **data: object) -> None:
    ctx = make_ctx(query, data, callback_data.cents)
    await ctx.put(topup_method=callback_data.method)
    await run(query, ctx, "topup_new")


async def on_amount_text(message: Message, **data: object) -> None:
    try:
        cents = parse_money(message.text or "")
    except ValueError:
        await message.answer("Отправьте сумму в долларах числом, например 15 или 7.5.")
        return
    await run(message, make_ctx(message, data, cents), "topup_new")


@view("topup_new")
async def topup_new_view(ctx: Ctx) -> Rendered:
    return await _create(ctx, ctx.arg)


@view("check_topup")
async def check_topup(ctx: Ctx) -> Rendered:
    topup = await ctx.uow.topups.get(ctx.arg)
    client = provider(ctx.config, topup.method) if topup is not None else None
    stars = topup is not None and topup.method == "stars"
    if topup is None or topup.user_id != ctx.user_id or (client is None and not stars):
        raise Notice("Счёт не найден. Создайте новый.")
    if topup.status == "paid":
        raise Notice("Этот счёт уже оплачен, баланс пополнен.")
    if client is None:
        raise Notice(NOT_YET)  # the stars bot credits stars itself, so only the status is re-read
    throttle.cooldown("check_topup", ctx.user_id)
    try:
        done = await poll_topup(ctx.uow, client, topup)
    except PaymentError as error:
        raise Notice("Платёжная система не отвечает. Проверьте чуть позже.") from error
    if done is None and topup.status != "expired":
        raise Notice(NOT_YET)
    if done is None or done.result == "expired":
        return await expired_screen(ctx, topup)
    if done.result == "underpaid":
        await topup_underpaid(ctx.bot, ctx.config, ctx.uow, topup, done)
        raise Notice("Пришла неполная сумма. Напишите менеджеру — разберёмся.")
    if done.result == "paid":
        await topup_credited(ctx.bot, ctx.config, ctx.uow, topup)
    return await open_view(ctx, "profile")


def register(router: Router) -> None:
    router.callback_query.register(on_amount, AmountCb.filter())
    router.message.register(on_amount_text, TopUpState.amount, F.text)
