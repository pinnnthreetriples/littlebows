from shop_bot.handlers.context import Ctx, view
from shop_bot.handlers.user.profile import user_or_fail
from shop_bot.keyboards.builder import nav_row
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.i18n import mark, t
from shop_bot.services.ledger import op_line, pager
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose

PER_PAGE = 8
EMPTY = mark("Движений по балансу пока нет.")


@view("balance_history")
async def balance_history_view(ctx: Ctx) -> Rendered:
    user = await user_or_fail(ctx)
    number, pages, rows = await pager(ctx.uow, user.id, ctx.arg, PER_PAGE)  # arg is the page
    lines = [op_line(row, ctx.config.tz, admin_view=False) for row in rows]
    pager_rows = []
    if pages > 1:
        prev_cb = SysCb(name="balance_history", arg=pages if number == 1 else number - 1).pack()
        next_cb = SysCb(name="balance_history", arg=1 if number == pages else number + 1).pack()
        pager_rows.append(nav_row(number, pages, prev_cb, next_cb))
    return await compose(
        ctx.uow,
        "balance_history",
        slots={"balance_pages": pager_rows},
        tail="\n".join(lines or [t(EMPTY)]),
        admin=ctx.edit_mode,
    )
