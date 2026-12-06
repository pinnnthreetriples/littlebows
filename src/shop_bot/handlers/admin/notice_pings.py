"""The newbie's timed messages (services/newbie_pings.py) in «🔔 Уведомления»: a line each with
what was sent and what did not reach, and a switch each."""

from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.services.newbie_pings import KINDS, switch_key
from shop_bot.services.render import Rows

HEADER = "⏱ Сообщения новичкам"


async def pings_block(ctx: Ctx) -> tuple[str, Rows]:
    counts = await ctx.uow.newbie_pings.counts()
    lines, rows = [HEADER], []
    for kind in KINDS:
        on = await ctx.uow.settings.get_bool(switch_key(kind.key))
        mine = counts.get(kind.key, {})
        lines.append(
            f"{'✅' if on else '⏸'} {kind.title} · отправлено {mine.get('done', 0)} · "
            f"не доставлено {mine.get('failed', 0)}"
        )
        label = f"{'⏸ Выключить' if on else '▶️ Включить'}: {kind.title}"
        rows.append([cb(label, adm("notices", "ping", value=kind.key))])
    return "\n".join(lines), rows


async def switch_ping(ctx: Ctx, kind: str) -> str:
    """Switches the message `kind`; returns the toast."""
    if kind not in {k.key for k in KINDS}:
        return "Нет такого сообщения"
    on = not await ctx.uow.settings.get_bool(switch_key(kind))
    await ctx.uow.settings.set(switch_key(kind), "1" if on else "0")
    return "Включено" if on else "Выключено"
