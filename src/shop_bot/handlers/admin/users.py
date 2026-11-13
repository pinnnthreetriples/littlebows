"""«👥 Пользователи»: the newest users, a search by ID or @tag, and a user's card with the
actions on it (give videos or tries, write to them, block, look into their archive)."""

from collections.abc import Awaitable, Callable

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.game_ask import ask
from shop_bot.handlers.admin.stats import money
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins, archive
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS
from shop_bot.services.pagination import page_count, paginate
from shop_bot.services.promo import localize
from shop_bot.services.render import Rendered, Rows
from shop_bot.services.user_admin import set_banned

FIND_PROMPT = "Пришлите ID пользователя или его @тег. Он должен хотя бы раз нажать /start."
PER_PAGE = 10
ARCHIVE_PER_PAGE = 15


def users_cb(action: str = "list", user_id: int = 0, page: int = 1) -> str:
    return adm("users", action, user_id, page)


def _list_label(user: User) -> str:
    name = user.first_name or "—"
    tag = f" · @{user.username}" if user.username else ""
    return f"{'🚫 ' if user.banned else ''}{name}{tag}"


async def list_panel(ctx: Ctx, page_no: int = 1) -> Rendered:
    total = await ctx.uow.stats.users_since(None)
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    users = await ctx.uow.users.newest(PER_PAGE, (page - 1) * PER_PAGE)
    rows: Rows = [[cb("🔎 Найти по ID или @тегу", users_cb("find"))]]
    rows += [[cb(_list_label(u), users_cb("card", u.id))] for u in users]
    if pages > 1:
        prev_page = pages if page == 1 else page - 1
        next_page = 1 if page == pages else page + 1
        rows.append(nav_row(page, pages, users_cb(page=prev_page), users_cb(page=next_page)))
    banned = await ctx.uow.users.banned_count()
    text = (
        f"👥 Пользователи: {total} — все, кто хоть раз нажал /start. "
        f"Заблокировано вами: {banned}.\n"
        "Новые сверху; 🚫 — заблокированные. Нажмите на пользователя, чтобы открыть его карточку, "
        "или найдите его по ID или @тегу."
    )
    return panel(text if total else "👥 Пользователей пока нет.", rows)


async def card_panel(ctx: Ctx, user: User, note: str = "") -> Rendered:
    count, paid = await ctx.uow.stats.purchases_of(user.id)
    lang = LANGS.get(user.lang or "", "не выбран")
    status = "🚫 заблокирован вами" if user.banned else "✅ может пользоваться ботом"
    if user.blocked:
        status += " (остановил бота)"
    lines = [
        f"👤 {user.first_name or '—'}" + (f" · @{user.username}" if user.username else ""),
        f"ID: {user.id}",
        f"Язык: {lang}",
        f"С нами с {localize(user.created_at, ctx.config.tz):%d.%m.%Y}"
        + (f", пришёл: {user.source}" if user.source else ""),
        f"🛒 Покупок: {count} · {money(paid)}",
        f"🎬 Видео в архиве: {await ctx.uow.videos.issued_count(user.id)}",
        f"🍀 Попыток на счёте: {user.tries_balance} "
        f"(выиграно и подарено: {user.bonus_tries}, куплено: {user.game_tries})",
        f"🔔 Напоминание об играх: {'вкл' if user.luck_reminder else 'выкл'}",
        f"Статус: {status}",
    ]
    if note:
        lines += ["", note]
    ban = (
        cb("✅ Разблокировать", users_cb("unban", user.id), "success")
        if user.banned
        else cb("🚫 Заблокировать", users_cb("ban", user.id))
    )
    rows: Rows = [
        [
            cb("🎬 Выдать видео", users_cb("videos", user.id)),
            cb("🍀 Выдать попытки", users_cb("tries", user.id)),
        ],
        [cb("💬 Написать", users_cb("msg", user.id)), cb("📂 Архив", users_cb("archive", user.id))],
        [ban],
        [cb("⬅️ К пользователям", users_cb())],
    ]
    return panel("\n".join(lines), rows)


async def archive_panel(ctx: Ctx, user: User, page_no: int) -> Rendered:
    found = await archive.entries(ctx.uow, user.id)
    page = paginate(found, page_no, ARCHIVE_PER_PAGE)
    lines = [
        f"{localize(e.at, ctx.config.tz):%d.%m.%Y} · "
        f"{e.title + ' · ' if e.title else ''}{e.url or f'Видео №{e.issue_id}'}"
        for e in page.items
    ]
    rows: Rows = []
    if page.total > 1:
        prev_cb = users_cb("archive", user.id, max(1, page.number - 1))
        next_cb = users_cb("archive", user.id, min(page.total, page.number + 1))
        rows.append(nav_row(page.number, page.total, prev_cb, next_cb))
    rows.append([cb("⬅️ К карточке", users_cb("card", user.id))])
    head = f"📂 Архив {user.first_name or user.id}: {len(found)}"
    return panel("\n".join([head, "", *lines]) if found else f"{head}\n\nПока пусто.", rows)


async def get_user(ctx: Ctx, user_id: int) -> User:
    user = await ctx.uow.users.get(user_id)
    if user is None:
        raise Notice("Пользователь не найден.")
    return user


async def _card(ctx: Ctx, user: User, _data: AdmCb) -> Rendered:
    return await card_panel(ctx, user)


async def _ban(ctx: Ctx, user: User, data: AdmCb) -> Rendered:
    banned = data.action == "ban"
    await set_banned(ctx.uow, await admins.all_ids(ctx.uow, ctx.config), user, banned)
    note = "🚫 Заблокирован: бот и игры для него закрыты." if banned else "✅ Разблокирован."
    return await card_panel(ctx, user, note)


async def _archive(ctx: Ctx, user: User, data: AdmCb) -> Rendered:
    return await archive_panel(ctx, user, data.page)


async def _message(ctx: Ctx, user: User, _data: AdmCb) -> Rendered:
    from shop_bot.handlers.admin.support_inputs import begin_reply

    thread = await ctx.uow.support.thread_for_user(user.id, create=True)
    if thread is None:
        raise Notice("Не удалось открыть переписку.")
    return await begin_reply(ctx, thread.id)


def _asker(kind: str, text: str) -> Callable[[Ctx, User, AdmCb], Awaitable[Rendered]]:
    async def handler(ctx: Ctx, user: User, _data: AdmCb) -> Rendered:
        who = user.first_name or user.id
        return await ask(ctx, kind, f"{who}: {text}", users_cb("card", user.id), user_id=user.id)

    return handler


ACTIONS: dict[str, Callable[[Ctx, User, AdmCb], Awaitable[Rendered]]] = {
    "ban": _ban,
    "unban": _ban,
    "archive": _archive,
    "videos": _asker("user_videos", "сколько видео выдать? Пришлите число."),
    "tries": _asker("user_tries", "сколько попыток в играх выдать? Пришлите число."),
    "msg": _message,
}


@section("users")
async def users_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.page)
    if data.action == "find":
        return await ask(ctx, "user_find", FIND_PROMPT, users_cb())
    user = await get_user(ctx, data.item_id)
    return await ACTIONS.get(data.action, _card)(ctx, user, data)
