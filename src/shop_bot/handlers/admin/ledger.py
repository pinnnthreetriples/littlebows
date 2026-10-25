from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.ledger import op_line, pager, reconciliation
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 8
EMPTY = "Движений по балансу пока нет."


@section("ledger")
async def ledger_section(ctx: Ctx, data: AdmCb) -> Rendered:
    user = await ctx.uow.users.get(data.item_id)
    if user is None:
        raise Notice("Пользователь не найден.")
    number, pages, rows = await pager(ctx.uow, user.id, data.page, PER_PAGE)
    who = f"@{user.username}" if user.username else user.first_name or f"id {user.id}"
    lines = [op_line(row, ctx.config.tz, admin_view=True) for row in rows]
    check = reconciliation(user.balance_cents, await ctx.uow.ledger.total(user.id))
    text = "\n".join(
        [f"📜 Баланс {who} — {usd(user.balance_cents)}", "", *(lines or [EMPTY]), "", check]
    )
    buttons: Rows = []
    if pages > 1:

        def to(page: int) -> str:
            return adm("ledger", "list", user.id, page)

        buttons.append(
            nav_row(
                number,
                pages,
                to(pages if number == 1 else number - 1),
                to(1 if number == pages else number + 1),
            )
        )
    buttons.append([cb("⬅️ К пользователю", adm("clients", "item", user.id))])
    return panel(text, buttons)
