"""«🏷 Промокоды»: the lists, a code's card, who used it, on/off and delete. Making a code and
editing its terms is the wizard in promo_wizard.py."""

from collections.abc import Awaitable, Callable
from datetime import datetime

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.handlers.admin.admin_lists import person, when
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.admin.promo_text import Terms, terms_lines
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.list_rows import Who
from shop_bot.services import admin_journal, main_only
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.pagination import paginate
from shop_bot.services.promo import status
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 8
WHO_PER_PAGE = 15
INTRO = (
    "🏷 Промокоды — скидка в процентах на одну покупку. Покупатель вводит код на экране оплаты; "
    "скидка считается и в звёздах, и в долларах. Использование засчитывается, когда покупка "
    "оплачена."
)
STATUS = {
    "on": "🟢 активен",
    "off": "⏸ выключен",
    "expired": "⌛ срок истёк",
    "used_up": "🚫 использован полностью",
}


def promo_cb(action: str = "list", item_id: int = 0, page: int = 1, value: str = "") -> str:
    return adm("promo", action, item_id, page, value)


def wizard_cb(action: str, item_id: int = 0, value: str = "") -> str:
    return adm("promow", action, item_id, 1, value)


def _split(promos: list[PromoCode], now: datetime) -> tuple[list[PromoCode], list[PromoCode]]:
    active = [p for p in promos if status(p, now) == "on"]
    return active, [p for p in promos if p not in active]


async def main_panel(ctx: Ctx) -> Rendered:
    active, other = _split(await ctx.uow.promos.added_by_admins(), utc_now())
    rows: Rows = [
        [cb("➕ Создать", wizard_cb("new"), "success")],
        [cb(f"🟢 Активные ({len(active)})", promo_cb("act"))],
        [cb(f"⚪️ Выключенные / истёкшие ({len(other)})", promo_cb("off"))],
    ]
    return panel(INTRO, rows)


def _label(promo: PromoCode, now: datetime) -> str:
    state = status(promo, now)
    total = "∞" if promo.max_uses is None else promo.max_uses
    mark = "" if state == "on" else f"{STATUS[state].split()[0]} "
    return f"{mark}{promo.code} · {promo.percent}% · {promo.uses}/{total}"


def _pager(kind: str, number: int, total: int) -> Rows:
    if total <= 1:
        return []
    prev_cb = promo_cb(kind, 0, max(1, number - 1))
    next_cb = promo_cb(kind, 0, min(total, number + 1))
    return [nav_row(number, total, prev_cb, next_cb)]


async def list_panel(ctx: Ctx, kind: str, page_no: int) -> Rendered:
    now = utc_now()
    active, other = _split(await ctx.uow.promos.added_by_admins(), now)
    items = active if kind == "act" else other
    page = paginate(items, page_no, PER_PAGE)
    rows: Rows = [[cb(_label(p, now), promo_cb("item", p.id))] for p in page.items]
    rows += _pager(kind, page.number, page.total)
    rows.append([cb("⬅️ Назад", promo_cb())])
    title = "🟢 Активные промокоды" if kind == "act" else "⚪️ Выключенные и истёкшие промокоды"
    return panel(f"{title}: {len(items)}." if items else f"{title}: пока нет.", rows)


async def card_panel(ctx: Ctx, promo: PromoCode) -> Rendered:
    now = utc_now()
    terms = Terms(promo.percent, promo.scopes, promo.max_uses, promo.per_user, promo.expires_at)
    lines = terms_lines(terms, now, ctx.config.tz, used=promo.uses)
    head = [f"🏷 Промокод {promo.code}", f"Статус: {STATUS[status(promo, now)]}"]
    item = promo.id
    switch = "⏸ Выключить" if promo.active else "▶️ Включить"
    edits: Rows = [
        [
            cb("✏️ Скидка", wizard_cb("step", item, "percent")),
            cb("✏️ На что", wizard_cb("step", item, "scopes")),
        ],
        [
            cb("✏️ Лимиты", wizard_cb("step", item, "uses")),
            cb("✏️ Срок", wizard_cb("step", item, "expiry")),
        ],
    ]
    if promo.percent > main_only.top_discount(ctx.config, ctx.user_id):
        edits = []  # another admin only reads the terms; switching the code off stays
        lines.append(main_only.DISCOUNT)
    rows: Rows = [
        *edits,
        *([[cb(switch, promo_cb("toggle", item))]] if edits or promo.active else []),
        [cb("📊 Кто использовал", promo_cb("who", item))],
        [cb("🗑 Удалить", promo_cb("del", item), "danger")],
        [cb("⬅️ Назад", promo_cb())],
    ]
    return panel("\n".join([*head, *lines]), rows)


def _person(user: User) -> str:
    return f"👤 {person(Who(user.id, user.username, user.first_name))}"


async def who_panel(ctx: Ctx, promo: PromoCode, page_no: int) -> Rendered:
    total = await ctx.uow.promos.uses_count(promo.id)
    page = paginate(list(range(total)), page_no, WHO_PER_PAGE)
    offset = (page.number - 1) * WHO_PER_PAGE
    used = await ctx.uow.promos.users_of(promo.id, WHO_PER_PAGE, offset)
    lines = [
        f"{offset + n}. {_person(user)} {when(at, ctx.config.tz)}"
        for n, (user, at) in enumerate(used, start=1)
    ]
    rows: Rows = []
    if page.total > 1:
        prev_cb = promo_cb("who", promo.id, max(1, page.number - 1))
        next_cb = promo_cb("who", promo.id, min(page.total, page.number + 1))
        rows.append(nav_row(page.number, page.total, prev_cb, next_cb))
    rows.append([cb("⬅️ Назад", promo_cb("item", promo.id))])
    head = f"📊 Кто использовал {promo.code} 👥 {total}"
    return panel("\n\n".join([head, "\n".join(lines) or "👤 Пока никого."]), rows)


async def _get(ctx: Ctx, item_id: int) -> PromoCode:
    promo = await ctx.uow.promos.get(item_id)
    if promo is None or promo.owner_id is not None:
        raise Notice("Промокод не найден.")
    return promo


async def _ask_delete(_ctx: Ctx, promo: PromoCode, _data: AdmCb) -> Rendered:
    rows: Rows = [
        [cb("Да, удалить", promo_cb("delok", promo.id), "danger")],
        [cb("Нет", promo_cb("item", promo.id))],
    ]
    text = f"Удалить промокод {promo.code}? Список тех, кто его использовал, тоже сотрётся."
    return panel(text, rows)


async def _toggle(ctx: Ctx, promo: PromoCode, _data: AdmCb) -> Rendered:
    if not promo.active:
        main_only.require_discount(ctx.config, ctx.user_id, promo.percent)
    promo.active = not promo.active
    states = ("выключен", "включён") if promo.active else ("включён", "выключен")
    admin_journal.note(ctx.uow, ctx.user_id, "promo_edit", promo.code, *states)
    return await card_panel(ctx, promo)


async def _who(ctx: Ctx, promo: PromoCode, data: AdmCb) -> Rendered:
    return await who_panel(ctx, promo, data.page)


async def _delete(ctx: Ctx, promo: PromoCode, _data: AdmCb) -> Rendered:
    terms = f"{promo.code}, {promo.percent}%"
    await ctx.uow.promos.remove(promo)
    admin_journal.note(ctx.uow, ctx.user_id, "promo_delete", terms)
    return await main_panel(ctx)


CODE_ACTIONS: dict[str, Callable[[Ctx, PromoCode, AdmCb], Awaitable[Rendered]]] = {
    "toggle": _toggle,
    "who": _who,
    "del": _ask_delete,
    "delok": _delete,
}


@section("promo")
async def promo_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action in ("act", "off"):
        return await list_panel(ctx, data.action, data.page)
    if data.action == "list":
        return await main_panel(ctx)
    promo = await _get(ctx, data.item_id)
    handler = CODE_ACTIONS.get(data.action)
    return await card_panel(ctx, promo) if handler is None else await handler(ctx, promo, data)
