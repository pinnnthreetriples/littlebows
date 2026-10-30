"""The invoice and the "invoice expired / cancelled" screens: DB screens the admin edits.

The invoice's amount and lifetime come above its text. Two buttons get what only the bot knows:
«Перейти к оплате» (`sys:pay_go`) the payment link, «Создать новый счёт» (`sys:topup_again`)
the amount and the method of the invoice that died."""

from typing import cast, get_args

from shop_bot.db.models.shop import TopUp
from shop_bot.handlers.context import Ctx, view
from shop_bot.keyboards.callbacks import AmountCb, SysCb, TopUpMethod
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import t
from shop_bot.services.lifetime import minutes_left
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose, rebind

SCREEN = "topup_invoice"
EXPIRED = "topup_expired"
CANCELLED = "topup_cancelled"
PAY_GO, AGAIN = "pay_go", "topup_again"


def _minutes_word(n: int) -> str:
    if n % 100 in range(11, 15) or n % 10 in (0, 5, 6, 7, 8, 9):
        return "минут"
    return "минуту" if n % 10 == 1 else "минуты"


async def expired_screen(ctx: Ctx, topup: TopUp, key: str = EXPIRED) -> Rendered:
    """The invoice is dead: one tap makes a new one for the same amount and method."""
    rendered = await compose(ctx.uow, key, admin=ctx.edit_mode)
    # A method nobody serves any more (an old "crypto" row) renews as CryptoBot.
    method = topup.method if topup.method in get_args(TopUpMethod) else "cryptobot"
    again = AmountCb(cents=topup.amount_cents, method=cast(TopUpMethod, method))
    rendered.rows = rebind(rendered.rows, SysCb(name=AGAIN).pack(), callback=again.pack())
    return rendered


async def invoice_screen(ctx: Ctx, topup: TopUp) -> Rendered:
    """The amount and the lifetime are the bot's; the instruction under them is the admin's text."""
    stars = f" — {topup.stars:,} ⭐".replace(",", " ") if topup.stars else ""
    left = minutes_left(topup, await ctx.uow.settings.get_int("invoice_minutes"))
    head = t(
        "Счёт на {amount}{stars}.\nСчёт действует {left} {word}.",
        amount=usd(topup.amount_cents),
        stars=stars,
        left=left,
        word=_minutes_word(left),  # Russian plurals; other languages write «min»
    )
    rendered = await compose(
        ctx.uow,
        SCREEN,
        arg=topup.id,  # «Проверить оплату» checks this invoice
        head=f"{head}\n\n",
        hide=frozenset() if topup.pay_url else frozenset({f"sys:{PAY_GO}"}),
        admin=ctx.edit_mode,
    )
    pay = SysCb(name=PAY_GO, arg=topup.id).pack()
    rendered.rows = rebind(rendered.rows, pay, callback=None, url=topup.pay_url)
    return rendered


@view(PAY_GO, AGAIN)
async def outside_the_invoice(_ctx: Ctx) -> Rendered:
    """These buttons only work on the invoice screens, which fill them in."""
    raise Notice(t("Эта кнопка работает только на экране счёта. Откройте пополнение заново."))
