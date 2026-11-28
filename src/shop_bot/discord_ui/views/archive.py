"""«📂МОЙ АРХИВ📂»: the buyer's links and videos, paged. A Telegram video is a button here
(`sys:archive_video:<issue_id>`), where Telegram has a deep link; a press sends it to the DMs."""

from aiogram.types import MessageEntity

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Notice, Reply
from shop_bot.discord_ui.views.registry import dview
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.services.archive import COUNT, EMPTY, VIDEO, Entry, entries, line
from shop_bot.services.discord_video import deliver_issue_to_discord
from shop_bot.services.entities import join_lines, utf16_len
from shop_bot.services.errors import Notice as Refusal
from shop_bot.services.i18n import t
from shop_bot.services.pagination import paginate
from shop_bot.services.render import Rows
from shop_bot.services.screens import compose

# Two rows of five video buttons, the pager, «Обновить» and «Назад»: Discord allows five rows.
PER_PAGE = 10
ROW_WIDTH = 5


def _link(entry: Entry, prefix: str) -> tuple[str, list[MessageEntity]]:
    """A link line; the url is marked so that Discord markdown leaves it as it is."""
    text = line(entry)
    url = MessageEntity(
        type="url", offset=utf16_len(prefix + text[: -len(entry.url)]), length=utf16_len(entry.url)
    )
    return prefix + text, [url]


def _body(items: list[Entry], newest: int, total: int) -> tuple[str, list[MessageEntity]]:
    lines: list[tuple[str, list[MessageEntity]]] = [(t(COUNT, count=total) + "\n", [])]
    for i, entry in enumerate(items):
        prefix = f"{newest - i}. "
        if entry.issue_id is None:
            lines.append(_link(entry, prefix))
        else:
            lines.append((prefix + t(VIDEO, number=newest - i), []))
    return join_lines(lines)


def _video_rows(items: list[Entry], newest: int) -> Rows:
    buttons = [
        cb(t(VIDEO, number=newest - i), SysCb(name="archive_video", arg=entry.issue_id).pack())
        for i, entry in enumerate(items)
        if entry.issue_id is not None
    ]
    return [buttons[i : i + ROW_WIDTH] for i in range(0, len(buttons), ROW_WIDTH)]


@dview("archive")
async def archive_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the page, from the pager and the refresh button."""
    found = await entries(ctx.uow, ctx.user.id)
    if not found:
        return await compose(ctx.uow, "archive", tail=t(EMPTY))
    page = paginate(found, ctx.arg, PER_PAGE)
    newest = len(found) - (page.number - 1) * PER_PAGE  # entries are numbered by when they came
    tail, entities = _body(page.items, newest, len(found))
    pager: Rows = []
    if page.total > 1:
        prev_cb = SysCb(name="archive", arg=max(1, page.number - 1)).pack()
        next_cb = SysCb(name="archive", arg=min(page.total, page.number + 1)).pack()
        pager.append(nav_row(page.number, page.total, prev_cb, next_cb))
    rendered = await compose(
        ctx.uow,
        "archive",
        arg=page.number,  # the refresh button stays on the page
        slots={"archive_pages": pager},
        tail=tail,
        tail_entities=entities,
    )
    rendered.rows = [*_video_rows(page.items, newest), *rendered.rows]
    return rendered


@dview("archive_video")
async def archive_video_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the issue id; only the buyer's own videos are sent, to their DMs."""
    try:
        return Notice(await deliver_issue_to_discord(ctx.uow, ctx.user.id, ctx.arg))
    except Refusal as error:
        return Notice(str(error))
