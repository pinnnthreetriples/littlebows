"""A paginated list of shop products to choose from (a game's free prize, a tier's prize)."""

from collections.abc import Callable

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.services.pagination import paginate
from shop_bot.services.pricing import usd
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 8


async def pick_product(
    ctx: Ctx,
    text: str,
    page_no: int,
    *,
    here: Callable[[int], str],
    choose: Callable[[int], str],
    back: str,
    extra: Rows | None = None,
) -> Rendered:
    """`here(page)` and `choose(product_id)` build the callbacks of the pager and the products."""
    products = await ctx.uow.catalog.products()
    page = paginate(products, page_no, PER_PAGE)
    rows: Rows = list(extra or [])
    rows += [[cb(f"{p.name[:30]} · {usd(p.price_cents)}", choose(p.id))] for p in page.items]
    if page.total > 1:
        prev_page = page.total if page.number == 1 else page.number - 1
        next_page = 1 if page.number == page.total else page.number + 1
        rows.append(nav_row(page.number, page.total, here(prev_page), here(next_page)))
    rows.append([cb("⬅️ Назад", back)])
    return panel(text if products else "В каталоге нет активных товаров.", rows)
