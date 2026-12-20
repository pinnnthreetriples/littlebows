"""«💸 Выплаты звёзд» in «🍀 Зона удачи»: the stars players withdrew (services/games/withdraw.py): who waits
for them to be sent and who got them. The owner's message about a withdrawal and the button «Отправил»
here both mark a payout «sent»."""

from datetime import UTC, datetime

from shop_bot.db.models.room import Payout
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.games.pay_out import SECTION
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows

LIMIT = 20  # the latest payouts of one list
TITLES = {"new": "⏳ Ждут отправки", "sent": "✅ Отправлены"}


def _person(first_name: str, username: str, user_id: int) -> str:
    return f"@{username}" if username else f"{first_name or 'без имени'} (id {user_id})"


def _line(payout: Payout, person: str, shown: datetime | None, ctx: Ctx) -> str:
    at = (shown or payout.created_at).replace(tzinfo=UTC).astimezone(ctx.config.tz)
    return f"{person} · ⭐ {payout.amount} · {at:%d.%m %H:%M}"


async def payouts_panel(ctx: Ctx, status: str, page: int = 0) -> Rendered:
    total = await ctx.uow.wallet.payouts_count(status)
    pages = max((total + LIMIT - 1) // LIMIT, 1)
    page = min(max(page, 0), pages - 1)
    found = await ctx.uow.wallet.payouts(status, LIMIT, offset=page * LIMIT)
    lines = [_line(p, _person(name, nick, p.user_id), p.sent_at, ctx) for p, name, nick in found]
    start = page * LIMIT + 1
    body = "\n".join(f"{n}. {line}" for n, line in enumerate(lines, start=start)) or "Пока никого."
    rows: Rows = []
    if status == "new":
        rows = [
            [cb(f"✅ Отправил: {line}", adm(SECTION, "sent", p.id), "success")]
            for (p, _, _), line in zip(found, lines, strict=True)
        ]
    if total > LIMIT:
        nav = []
        if page > 0:
            nav.append(cb("⬅️", adm(SECTION, "list", page=page, value=status)))
        if page + 1 < pages:
            nav.append(cb("➡️", adm(SECTION, "list", page=page + 2, value=status)))
        rows.append(nav)
    other = "sent" if status == "new" else "new"
    rows.append([cb(TITLES[other], adm(SECTION, "list", page=1, value=other))])
    rows.append([cb("⬅️ К зоне удачи", adm("games"))])
    heading = f"{TITLES[status]} · {total}"
    if pages > 1:
        heading = f"{heading} (стр. {page + 1}/{pages})"
    return panel(f"💸 Выплаты звёзд\n{heading}\n\n{body}", rows)


@section(SECTION)
async def payouts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action != "sent":
        page = max(data.page - 1, 0)
        return await payouts_panel(ctx, "sent" if data.value == "sent" else "new", page=page)
    claimed = await ctx.uow.wallet.claim_payout(data.item_id, utc_now())
    if claimed:
        await ctx.uow.commit()
    screen = await payouts_panel(ctx, "new")
    screen.toast = "Отмечено: отправлено" if claimed else "Эта выплата уже отмечена другим админом."
    return screen
