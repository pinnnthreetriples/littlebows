"""«🎬 Видео › Новичкам › 📋 Порядок › 🎁 Призовые»: the videos of the order a newbie's scenario
ends with (a random one of the marked; none marked: the first of the order)."""

from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.video_starter_view import route
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.video_starter_scan import post_number

GIFTS = "vs_gift"
PAGE = 8


def gifts_route(action: str = "list", page: int = 1, item_id: int = 0) -> str:
    return adm(GIFTS, action, item_id, page)


@section(GIFTS)
async def gifts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    repo = ctx.uow.video_starter
    if data.action == "toggle":
        if await repo.toggle_gift(data.item_id) is None:
            raise Notice("Видео нет в порядке. Обновите список.")
        admin_journal.note(ctx.uow, ctx.user_id, "starter", "изменены призовые видео")
        await ctx.uow.commit()
    order = await repo.sequence()
    marked = await repo.gift_ids()
    numbers = await repo.post_numbers(order) if order else {}
    pages = max(1, (len(order) + PAGE - 1) // PAGE)
    page = min(max(1, data.page), pages)
    rows: Rows = []
    for n, link in enumerate(order[(page - 1) * PAGE : page * PAGE], (page - 1) * PAGE + 1):
        sign = "🎁" if link.id in marked else "▫️"
        label = f"{sign} {n}. Пост №{post_number(link, numbers)}"
        rows.append([cb(label, gifts_route("toggle", page, link.id))])
    if pages > 1:
        rows.append([cb("◀️", gifts_route(page=page - 1)), cb("▶️", gifts_route(page=page + 1))])
    rows.append([cb("⬅️ К порядку", route("orders"))])
    chosen = sum(1 for link in order if link.id in marked)
    text = "\n".join(
        [
            f"🎁 Видео за сценарий новичка · {page}/{pages}",
            f"Отмечено: {chosen} из {len(order)}",
            "Выдаём случайное из отмеченных; ничего не отмечено — первое по порядку.",
        ]
    )
    return panel(text, rows)
