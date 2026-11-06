"""«📂МОЙ АРХИВ📂»: the links the user got, newest first, with their count and a pager."""

from shop_bot.handlers.context import Ctx, view
from shop_bot.keyboards.builder import nav_row
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.archive import Entry, entries
from shop_bot.services.i18n import mark, t
from shop_bot.services.pagination import paginate
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

# Telegram caps a message at 4096 characters: 15 links of up to ~200 characters fit with room.
PER_PAGE = 15
COUNT = mark("Видео получено: {count}")
EMPTY = mark("У тебя пока нет личного архива. Купи первое видео — и он создастся автоматически.")


def _line(entry: Entry) -> str:
    return f"💎 {entry.title}: {entry.url}" if entry.title else entry.url


@view("archive")
async def archive_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the page, from the pager and the refresh button."""
    found = await entries(ctx.uow, ctx.user_id)
    if not found:
        return await compose(ctx.uow, "archive", tail=t(EMPTY), admin=ctx.edit_mode)
    page = paginate(found, ctx.arg, PER_PAGE)
    newest = len(found) - (page.number - 1) * PER_PAGE  # entries are numbered by when they came
    lines = [f"{newest - i}. {_line(entry)}" for i, entry in enumerate(page.items)]
    pager: Rows = []
    if page.total > 1:
        prev_cb = SysCb(name="archive", arg=max(1, page.number - 1)).pack()
        next_cb = SysCb(name="archive", arg=min(page.total, page.number + 1)).pack()
        pager.append(nav_row(page.number, page.total, prev_cb, next_cb))
    tail = f"{t(COUNT, count=len(found))}\n\n" + "\n".join(lines)
    return await compose(
        ctx.uow,
        "archive",
        arg=page.number,  # the refresh button stays on the page
        slots={"archive_pages": pager},
        tail=tail,
        admin=ctx.edit_mode,
    )
