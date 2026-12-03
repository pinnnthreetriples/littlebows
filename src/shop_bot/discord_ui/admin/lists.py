"""The panel's lists made for Discord: a numbered text and a row of number buttons.

The Telegram lists put one button per line under the text; a Discord message holds five rows of
five, so the lines are numbered in the text and the buttons only carry the numbers."""

from collections.abc import Callable

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.handlers.admin.admin_lists import person
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.admin.promos import PER_PAGE as PROMOS_PER_PAGE
from shop_bot.handlers.admin.promos import STATUS, promo_cb
from shop_bot.handlers.admin.promos import _label as promo_label
from shop_bot.handlers.admin.promos import _split as split_promos
from shop_bot.handlers.admin.team import _name as admin_name
from shop_bot.handlers.admin.team import team_cb
from shop_bot.handlers.admin.users import PER_PAGE as USERS_PER_PAGE
from shop_bot.handlers.admin.users import users_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.list_rows import Who
from shop_bot.repos.span import ALL_TIME
from shop_bot.services import admins
from shop_bot.services.identity import platform_of
from shop_bot.services.lifetime import utc_now
from shop_bot.services.pagination import page_count, paginate
from shop_bot.services.promo import status
from shop_bot.services.render import BtnSpec, Rendered, Rows

ADMINS_PER_PAGE = 10


def numbers(first: int, targets: list[str]) -> Rows:
    """Buttons numbered from `first`, each opening its target; five to a row."""
    buttons = [cb(str(first + n), target) for n, target in enumerate(targets)]
    return [buttons[i : i + 5] for i in range(0, len(buttons), 5)]


def pager(page: int, pages: int, make: Callable[[int], str]) -> Rows:
    if pages <= 1:
        return []
    prev_page = pages if page == 1 else page - 1
    next_page = 1 if page == pages else page + 1
    return [nav_row(page, pages, make(prev_page), make(next_page))]


def _where(user: User) -> str:
    """«Discord» next to a name: the list has both messengers' people."""
    return " · Discord" if platform_of(user.id) == "dc" else ""


def _line(user: User) -> str:
    who = person(Who(user.id, user.username, user.first_name))
    return f"{'🚫 ' if user.banned else ''}{who}{_where(user)}"


async def users_list(ctx: Ctx, page_no: int = 1) -> Rendered:
    total = await ctx.uow.stats.users_in(ALL_TIME)
    pages = page_count(total, USERS_PER_PAGE)
    page = min(max(page_no, 1), pages)
    users = await ctx.uow.users.newest(USERS_PER_PAGE, (page - 1) * USERS_PER_PAGE)
    offset = (page - 1) * USERS_PER_PAGE
    banned = await ctx.uow.users.banned_count()
    head = (
        f"👥 Пользователи: {total} — все, кто хоть раз открыл магазин. "
        f"Заблокировано вами: {banned}.\n"
        "Новые сверху; 🚫 — заблокированные. Нажмите номер, чтобы открыть карточку, "
        "или найдите человека по ID или @тегу."
    )
    lines = [f"{offset + n}. {_line(u)}" for n, u in enumerate(users, start=1)]
    rows: Rows = [[cb("🔎 Найти по ID или @тегу", users_cb("find"))]]
    rows += numbers(offset + 1, [users_cb("card", u.id) for u in users])
    rows += pager(page, pages, lambda n: users_cb(page=n))
    text = "\n\n".join([head, "\n".join(lines)]) if total else "👥 Пользователей пока нет."
    return panel(text, rows)


async def promos_list(ctx: Ctx, kind: str, page_no: int) -> Rendered:
    now = utc_now()
    active, other = split_promos(await ctx.uow.promos.added_by_admins(), now)
    items = active if kind == "act" else other
    page = paginate(items, page_no, PROMOS_PER_PAGE)
    offset = (page.number - 1) * PROMOS_PER_PAGE
    title = "🟢 Активные промокоды" if kind == "act" else "⚪️ Выключенные и истёкшие промокоды"
    lines = [f"{offset + n}. {promo_label(p, now)}" for n, p in enumerate(page.items, start=1)]
    rows = numbers(offset + 1, [promo_cb("item", p.id) for p in page.items])
    rows += pager(page.number, page.total, lambda n: promo_cb(kind, 0, n))
    rows.append([cb("⬅️ Назад", promo_cb())])
    head = f"{title}: {len(items)}."
    text = "\n\n".join([head, "\n".join(lines)]) if items else f"{title}: пока нет."
    return panel(text, rows)


def promo_state(promo: PromoCode) -> str:
    return STATUS[status(promo, utc_now())]


async def admins_list(ctx: Ctx, page_no: int = 1, note: str = "") -> Rendered:
    users, config = ctx.uow.users, ctx.config
    main = config.main_admin_id
    lines = ["👮 Админы", ""]
    if main is not None:
        lines.append(f"Главный админ: {admin_name(await users.get(main), main)}")
    first = admins.discord_main(config)
    if first is not None:
        lines.append(f"Главный админ в Discord: {admin_name(await users.get(first), first)}")
    others = [i for i in config.admin_ids if i != main]
    others += [i for i in config.discord_admin_ids if i != first]
    if others:
        lines.append("Из настроек сервера (.env): " + ", ".join(str(i) for i in others))
    added = await ctx.uow.admins.ids()
    page = paginate(added, page_no, ADMINS_PER_PAGE)
    offset = (page.number - 1) * ADMINS_PER_PAGE
    lines.append(f"Добавлены в боте: {len(added)}" if added else "Добавленных в боте пока нет.")
    for n, user_id in enumerate(page.items, start=1):
        lines.append(f"{offset + n}. {admin_name(await users.get(user_id), user_id)}")
    if added:
        lines.append("Нажмите номер добавленного админа, чтобы убрать его.")
    if note:
        lines += ["", note]
    rows: Rows = [[cb("➕ Добавить админа", team_cb("add"), "success")]]
    removers: list[BtnSpec] = [
        cb(f"🗑 {offset + n}", team_cb("del", user_id)) for n, user_id in enumerate(page.items, 1)
    ]
    rows += [removers[i : i + 5] for i in range(0, len(removers), 5)]
    rows += pager(page.number, page.total, lambda n: adm("admins", "list", 0, n))
    return panel("\n".join(lines), rows)
