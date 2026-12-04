"""«💎 Премиум › Покупатели» and «⚠️ К возврату»: who bought a copy, and the payments that gave no
copy (the money is returned by hand, then the copy is marked handled)."""

from datetime import UTC

from shop_bot.db.models.invoices import CRYPTO_METHODS
from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.premium_offer_card import is_main, premium_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.repos.premium_lists import Entry
from shop_bot.services import premium_alerts
from shop_bot.services.errors import Notice
from shop_bot.services.premium_alerts import METHOD_NAMES
from shop_bot.services.pricing import usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

SHOWN = 20


def buyer(entry: Entry) -> str:
    if entry.username:
        return f"@{entry.username}"
    return " ".join((entry.first_name or "").split()) or f"id {entry.user_id}"


def paid(entry: Entry) -> str:
    """«⭐ 160 Stars», «$2.00 CryptoBot»."""
    amount = usd(entry.cents) if entry.method in CRYPTO_METHODS else f"⭐ {entry.stars}"
    return f"{amount} {METHOD_NAMES.get(entry.method, entry.method)}".strip()


def _when(ctx: Ctx, entry: Entry) -> str:
    return f"{entry.at.replace(tzinfo=UTC).astimezone(ctx.config.tz):%d.%m.%Y %H:%M}"


async def buyers_panel(ctx: Ctx, offer_id: int) -> Rendered:
    offer = await ctx.uow.premium.get(offer_id)
    if offer is None:
        raise Notice("Выпуск не найден.")
    total = (await ctx.uow.premium.counts(offer_id)).get("sold", 0)
    lines = [f"🧾 Покупатели выпуска «{offer.name}»: проданных копий {total}"]
    for entry in await ctx.uow.premium.entries(("sold",), offer_id, SHOWN):
        lines.append(f"{_when(ctx, entry)} · {buyer(entry)} · {paid(entry)}")
    if total > SHOWN:
        lines.append(f"…показаны последние {SHOWN}")
    return panel("\n".join(lines), [[cb("⬅️ К выпуску", premium_cb("item", offer_id))]])


def _row(entry: Entry) -> list[BtnSpec]:
    label = f"✅ Обработано: {buyer(entry)} · {paid(entry)}"
    return [cb(label, premium_cb("handled", entry.purchase_id, str(entry.offer_id)), "success")]


async def owed_panel(ctx: Ctx, offer_id: int = 0, note: str = "") -> Rendered:
    """The copies owed back (of one offer, or of all with 0). The main admin marks one handled
    once its money is returned."""
    entries = await ctx.uow.premium.entries(("refund_due",), offer_id or None, SHOWN)
    lines = [
        f"{note}⚠️ К возврату: оплачено, но видео не выдано",
        "Автоматических возвратов нет: верните деньги вручную тем способом, которым платили, "
        "и нажмите «Обработано» (напоминания прекратятся).",
        "",
    ]
    rows: Rows = []
    for entry in entries:
        lines.append(f"{_when(ctx, entry)} · «{entry.offer_name}» · {buyer(entry)} · {paid(entry)}")
        if is_main(ctx):
            rows.append(_row(entry))
    if not entries:
        lines.append("Ничего не ждёт возврата.")
    back = premium_cb("item", offer_id) if offer_id else premium_cb()
    rows.append([cb("⬅️ Назад", back)])
    return panel("\n".join(lines), rows)


async def mark_handled(ctx: Ctx, purchase_id: int, offer_id: int) -> Rendered:
    if not is_main(ctx):
        raise Notice("Отмечать возвраты обработанными может только главный админ.")
    done = await premium_alerts.mark_handled(ctx.uow, purchase_id)
    screen = await owed_panel(ctx, offer_id)
    screen.toast = "Отмечено: возврат обработан." if done else "Эта запись уже обработана."
    return screen
