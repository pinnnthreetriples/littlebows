"""Purchased links and owner-checked access to individual Telegram videos."""

from aiogram.types import MessageEntity
from aiogram.utils.deep_linking import create_start_link

from shop_bot.handlers.context import Ctx, view
from shop_bot.keyboards.builder import nav_row
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.archive import Entry, entries
from shop_bot.services.archive_video import send
from shop_bot.services.entities import join_lines, utf16_len
from shop_bot.services.i18n import mark, t
from shop_bot.services.pagination import paginate
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.screens import compose

# Telegram caps a message at 4096 characters: 15 links of up to ~200 characters fit with room.
PER_PAGE = 15
COUNT = mark("Видео получено: {count}")
EMPTY = mark("У тебя пока нет личного архива. Купи первое видео — и он создастся автоматически.")
VIDEO = mark("🎬 Видео №{number}")


def _line(entry: Entry) -> str:
    return f"💎 {entry.title}: {entry.url}" if entry.title else entry.url


async def _body(
    ctx: Ctx, items: list[Entry], newest: int, total: int
) -> tuple[str, list[MessageEntity]]:
    lines: list[tuple[str, list[MessageEntity]]] = [(t(COUNT, count=total) + "\n", [])]
    for i, entry in enumerate(items):
        number = newest - i
        prefix = f"{number}. "
        if entry.issue_id is None:
            lines.append((prefix + _line(entry), []))
            continue
        label = t(VIDEO, number=number)
        url = await create_start_link(ctx.bot, f"archive_{entry.issue_id}")
        entity = MessageEntity(
            type="text_link", offset=utf16_len(prefix), length=utf16_len(label), url=url
        )
        lines.append((prefix + label, [entity]))
    return join_lines(lines)


@view("archive_video")
async def archive_video_view(ctx: Ctx) -> Rendered:
    await send(ctx.uow, ctx.bot, ctx.user_id, ctx.arg)
    ctx.arg = 1
    return await archive_view(ctx)


@view("archive")
async def archive_view(ctx: Ctx) -> Rendered:
    """`ctx.arg` is the page, from the pager and the refresh button."""
    found = await entries(ctx.uow, ctx.user_id)
    if not found:
        return await compose(ctx.uow, "archive", tail=t(EMPTY), admin=ctx.edit_mode)
    page = paginate(found, ctx.arg, PER_PAGE)
    newest = len(found) - (page.number - 1) * PER_PAGE  # entries are numbered by when they came
    tail, entities = await _body(ctx, page.items, newest, len(found))
    pager: Rows = []
    if page.total > 1:
        prev_cb = SysCb(name="archive", arg=max(1, page.number - 1)).pack()
        next_cb = SysCb(name="archive", arg=min(page.total, page.number + 1)).pack()
        pager.append(nav_row(page.number, page.total, prev_cb, next_cb))
    return await compose(
        ctx.uow,
        "archive",
        arg=page.number,  # the refresh button stays on the page
        slots={"archive_pages": pager},
        tail=tail,
        tail_entities=entities,
        admin=ctx.edit_mode,
    )
