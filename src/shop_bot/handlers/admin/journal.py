"""«📒 Журнал» in «👮 Админы»: what the admins did, the newest first (services/admin_journal.py).
It is an action of the section «admins», so only the main admin gets here (main_only.py)."""

from zoneinfo import ZoneInfo

from shop_bot.db.models.admin_actions import AdminAction
from shop_bot.handlers.admin.admin_lists import person, stamp
from shop_bot.handlers.admin.common import adm, panel
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.repos.list_rows import Who
from shop_bot.services.admin_journal import KEEP, cut
from shop_bot.services.admin_journal_words import ACTIONS
from shop_bot.services.pagination import page_count
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 15
# Fifteen lines of these parts fit into Telegram's 4096 characters.
WHO_MAX, TARGET_SHOWN, VALUE_SHOWN = 32, 75, 45


def journal_cb(page: int = 1) -> str:
    return adm("admins", "journal", page=page)


def _who(who: Who) -> str:
    named = who.username or (who.first_name or "").strip()
    return cut(person(who) if named else f"id {who.user_id}", WHO_MAX)


def line(row: AdminAction, who: Who, tz: ZoneInfo) -> str:
    """«23.12 14:05 · @ivan · настройка: Цена видео: $1.00 → $1.20». The panels are plain text with
    entities, so a name or a promo code needs no escaping."""
    text = f"{stamp(row.at, tz)} · {_who(who)} · {ACTIONS.get(row.action, 'действие')}"
    if row.target:
        text += f": {cut(row.target, TARGET_SHOWN)}"
    before, after = cut(row.before, VALUE_SHOWN), cut(row.after, VALUE_SHOWN)
    if before:
        return f"{text}: {before} → {after or 'пусто'}"
    return f"{text}: {after}" if after else text


async def journal_panel(ctx: Ctx, page: int) -> Rendered:
    pages = page_count(await ctx.uow.admin_actions.count(), PER_PAGE)
    page = min(max(page, 1), pages)
    found = await ctx.uow.admin_actions.latest(PER_PAGE, (page - 1) * PER_PAGE)
    lines = [line(row, who, ctx.config.tz) for row, who in found]
    rows: Rows = []
    if pages > 1:
        rows.append(
            nav_row(page, pages, journal_cb(max(1, page - 1)), journal_cb(min(pages, page + 1)))
        )
    rows.append([cb("⬅️ К админам", adm("admins"))])
    head = f"📒 Журнал: что делали админы за последние {KEEP.days} дней"
    return panel(f"{head}\n\n" + ("\n".join(lines) or "Пока пусто."), rows)
