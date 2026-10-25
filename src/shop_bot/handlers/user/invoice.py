"""The invoice and the "invoice expired" screens: the admin edits the screen like any other."""

from typing import cast, get_args

from shop_bot.db.models.shop import TopUp
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import admin_colored, cb
from shop_bot.keyboards.callbacks import AmountCb, SysCb, TopUpMethod
from shop_bot.services.entities import load_entities, prepend_plain
from shop_bot.services.money import money
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.screens import admin_row, compose
from shop_bot.services.topup import minutes_left

SCREEN = "topup_invoice"
EXPIRED = "Срок действия счёта истёк. Создайте новый — это займёт секунду."
CANCELLED = "Этот счёт отменён. Создайте новый — это займёт секунду."


def _minutes_word(n: int) -> str:
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "минут"
    return "минуту" if n % 10 == 1 else "минуты"


async def invoice_admin_rows(ctx: Ctx) -> Rows:
    screen = await ctx.uow.screens.get(SCREEN)
    return admin_colored([admin_row(screen.id if screen else 0)])


async def expired_screen(ctx: Ctx, topup: TopUp, text: str = EXPIRED) -> Rendered:
    """The invoice is dead: one tap makes a new one for the same amount and method."""
    rendered = await compose(ctx.uow, SCREEN, body=("", []), tail=text)
    # A method nobody serves any more (an old "crypto" row) renews as CryptoBot.
    method = topup.method if topup.method in get_args(TopUpMethod) else "cryptobot"
    again = AmountCb(cents=topup.amount_cents, method=cast(TopUpMethod, method))
    rendered.rows = [
        [cb("🔁 Создать новый счёт", again.pack(), look="pay_new")],
        [cb("⬅️ Другой способ", SysCb(name="topup").pack(), look="pay_back")],
        *rendered.rows,
    ]
    if ctx.edit_mode:
        rendered.rows.extend(await invoice_admin_rows(ctx))
    return rendered


async def invoice_screen(ctx: Ctx, topup: TopUp) -> Rendered:
    """The amount and the lifetime are the bot's; the instruction under them is the admin's text."""
    fmt = await money(ctx.uow)
    stars = f" — {topup.stars:,} ⭐".replace(",", " ") if topup.stars else ""
    head = f"Счёт на {fmt(topup.amount_cents)}{stars}."
    if topup.method != "stars":
        left = minutes_left(topup, await ctx.uow.settings.get_int("invoice_minutes"))
        head += f"\nСчёт действует {left} {_minutes_word(left)}."
    screen = await ctx.uow.screens.get(SCREEN)
    text, entities = prepend_plain(
        head,
        screen.text if screen else "",
        load_entities(screen.entities) if screen else [],
    )
    rendered = await compose(ctx.uow, SCREEN, body=(text, entities))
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
        *rendered.rows,
    ]
    if ctx.edit_mode:
        rendered.rows.extend(await invoice_admin_rows(ctx))
    return rendered
