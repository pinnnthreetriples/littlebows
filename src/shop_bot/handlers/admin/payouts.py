"""«💸 Выплаты звёзд» in «🍀 Зона удачи»: the stars players withdrew (services/games/withdraw.py): who waits
for them to be sent, who got them, and which were rejected. Only the main admin gets here
(services/main_only.py). The owner's message about a withdrawal
offers «Отправил», «Вернуть ⭐» (reject + refund) and «Отклонить и бан» (confiscate + ban, after a
second question)."""

from datetime import UTC, datetime

from shop_bot.db.models.room import Payout
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, admins
from shop_bot.services.games.pay_out import SECTION, notify_refunded, request
from shop_bot.services.games.withdraw import start_window
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered, Rows

LIMIT = 20  # the latest payouts of one list
HANDLED = "Эта выплата уже обработана другим админом."
SURE = "⛔ Точно отклонить и забанить? Звёзды не вернутся игроку, а бот и игра закроются для него."
TITLES = {"new": "⏳ Ждут отправки", "sent": "✅ Отправлены", "rejected": "🚫 Отклонены"}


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
    tabs = [
        cb(label, adm(SECTION, "list", page=1, value=st))
        for st, label in TITLES.items()
        if st != status
    ]
    rows.append(tabs)
    rows.append([cb("⬅️ К зоне удачи", adm("games"))])
    heading = f"{TITLES[status]} · {total}"
    if pages > 1:
        heading = f"{heading} (стр. {page + 1}/{pages})"
    return panel(f"💸 Выплаты звёзд\n{heading}\n\n{body}", rows)


async def _reopen(ctx: Ctx, user_id: int, now: datetime) -> None:
    """The stars of a refused withdrawal are back, but its window was cleared with it. A player
    without a key could not start another one and would never take them out: one starts now."""
    user = await ctx.uow.users.get(user_id)
    if user is not None:
        await ctx.uow.refresh(user)
        start_window(user, now)


async def _note(ctx: Ctx, action: str, payout: Payout) -> None:
    person = await admin_journal.person(ctx.uow, payout.user_id)
    admin_journal.note(ctx.uow, ctx.user_id, action, f"{person}, {payout.amount} ⭐")


async def _handle_reject(ctx: Ctx, payout_id: int, *, ban: bool) -> str:
    now = utc_now()
    payout = await ctx.uow.wallet.reject_payout(payout_id, now, refund=not ban)
    if payout is None:
        return HANDLED
    banned = ban and not await admins.is_admin(ctx.uow, ctx.config, payout.user_id)
    if banned:
        await ctx.uow.users.set_banned(payout.user_id, True)
    if not ban:
        await _reopen(ctx, payout.user_id, now)
    await _note(ctx, "payout_ban" if banned else "payout_lost" if ban else "payout_back", payout)
    await ctx.uow.commit()
    if not ban:
        await notify_refunded(ctx.uow, ctx.bot, payout.user_id, payout.amount)
        return "Выплата отклонена, звёзды возвращены"
    return "Выплата отклонена, аккаунт заблокирован"


async def _request(ctx: Ctx, payout_id: int, *, ban: bool) -> Rendered:
    """The withdrawal as the message about it shows it; `ban`: with the question before a ban."""
    payout = await ctx.uow.wallet.payout(payout_id)
    if payout is None or payout.status != "new":
        screen = await payouts_panel(ctx, "new")
        screen.toast = HANDLED
        return screen
    text, rows = await request(ctx.uow, payout)
    if ban:
        text = f"{text}\n\n{SURE}"
        rows = [
            [cb("Да, отклонить и забанить", adm(SECTION, "banok", payout_id), "danger")],
            [cb("Нет", adm(SECTION, "item", payout_id))],
        ]
    return panel(text, rows)


@section(SECTION)
async def payouts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "sent":
        done = await ctx.uow.wallet.claim_payout(data.item_id, utc_now())
        if done:
            payout = await ctx.uow.wallet.payout(data.item_id)
            if payout is not None:
                await _note(ctx, "payout_sent", payout)
            await ctx.uow.commit()
        screen = await payouts_panel(ctx, "new")
        screen.toast = "Отмечено: отправлено" if done else HANDLED
        return screen
    if data.action in ("item", "ban"):
        return await _request(ctx, data.item_id, ban=data.action == "ban")
    if data.action in ("reject", "banok"):
        toast = await _handle_reject(ctx, data.item_id, ban=data.action == "banok")
        screen = await payouts_panel(ctx, "new")
        screen.toast = toast
        return screen
    page = max(data.page - 1, 0)
    status = data.value if data.value in TITLES else "new"
    return await payouts_panel(ctx, status, page=page)
