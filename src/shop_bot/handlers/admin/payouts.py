"""«💸 Выплаты звёзд» in «🍀 Зона удачи»: the stars players withdrew (services/games/withdraw.py): who waits
for them to be sent, who got them, and which were rejected. Only the main admin gets here
(services/main_only.py). The owner's message about a withdrawal
offers «Отправил», «Вернуть ⭐» (reject + refund) and «Отклонить и бан» (confiscate + ban, after a
second question). One stopped by a refund of the player's payment has «Уже отправил» instead of the
first: for stars that had left before the refund came. Returned stars go back to `game_stars_out`."""

from datetime import UTC

from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import adm, panel, section
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, admins
from shop_bot.services.games.pay_out import HELD, SECTION, notify_handled, request, warnings
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import BtnSpec, Rendered, Rows
from shop_bot.services.staff.accounting import record_game_payout

LIMIT = 20  # the latest payouts of one list
HANDLED = "Эта выплата уже обработана другим админом."
SURE = "⛔ Точно отклонить и забанить? Звёзды не вернутся игроку, а бот и игра закроются для него."
CONFIRM_SENT = (
    "⚠️ Крупное пополнение младше 21 дня — лучше не отправлять до указанной даты. "
    "Точно отметить как отправленное сейчас?"
)
TITLES = {"new": "⏳ Ждут отправки", "sent": "✅ Отправлены", "rejected": "🚫 Отклонены"}


def _person(user: User) -> str:
    name = (
        f"@{user.username}" if user.username else f"{user.first_name or 'без имени'} (id {user.id})"
    )
    return f"⛔ бан · {name}" if user.banned else name


def _line(payout: Payout, user: User, ctx: Ctx) -> str:
    at = (payout.sent_at or payout.created_at).replace(tzinfo=UTC).astimezone(ctx.config.tz)
    return f"{_person(user)} · ⭐ {payout.amount} · {at:%d.%m %H:%M}"


def _action(payout: Payout, line: str) -> BtnSpec:
    if payout.held_at is not None:
        return cb(f"⛔ Стоп: {line}", adm(SECTION, "item", payout.id), "danger")
    return cb(f"✅ Отправил: {line}", adm(SECTION, "sent", payout.id), "success")


async def payouts_panel(ctx: Ctx, status: str, page: int = 0) -> Rendered:
    total = await ctx.uow.payout_lists.count(status)
    pages = max((total + LIMIT - 1) // LIMIT, 1)
    page = min(max(page, 0), pages - 1)
    found = await ctx.uow.payout_lists.page(status, LIMIT, offset=page * LIMIT)
    lines = [_line(payout, user, ctx) for payout, user in found]
    entries = [f"{n}. {line}" for n, line in enumerate(lines, start=page * LIMIT + 1)]
    rows: Rows = []
    if status == "new":
        payouts = [payout for payout, _ in found]
        rows = [[_action(p, line)] for p, line in zip(payouts, lines, strict=True)]
        told = await warnings(ctx.uow, payouts, ctx.config.tz)
        entries = [
            f"{entry}\n{told[p.id]}" if p.id in told else entry
            for p, entry in zip(payouts, entries, strict=True)
        ]
    body = "\n".join(entries) or "Пока никого."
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


async def _note(ctx: Ctx, action: str, payout: Payout) -> None:
    person = await admin_journal.person(ctx.uow, payout.user_id)
    admin_journal.note(ctx.uow, ctx.user_id, action, f"{person}, {payout.amount} ⭐")


async def _handle_reject(ctx: Ctx, payout_id: int, *, ban: bool) -> str:
    payout = await ctx.uow.wallet.reject_payout(payout_id, utc_now(), refund=not ban)
    if payout is None:
        return HANDLED
    banned = ban and not await admins.is_admin(ctx.uow, ctx.config, payout.user_id)
    if banned:
        await ctx.uow.users.set_banned(payout.user_id, True)
    await _note(ctx, "payout_ban" if banned else "payout_lost" if ban else "payout_back", payout)
    await ctx.uow.commit()
    if not ban:
        await notify_handled(ctx.uow, ctx.bot, payout.id)
        return "Выплата отклонена, звёзды возвращены"
    return "Выплата отклонена, аккаунт заблокирован"


async def _request(ctx: Ctx, payout_id: int, *, confirm: str | None = None) -> Rendered:
    """The withdrawal as the message about it shows it; `confirm`: 'ban' or 'sent' question."""
    payout = await ctx.uow.wallet.payout(payout_id)
    if payout is None or payout.status != "new":
        screen = await payouts_panel(ctx, "new")
        screen.toast = HANDLED
        return screen
    text, rows = await request(ctx.uow, payout, ctx.config.tz)
    if confirm == "ban":
        text = f"{text}\n\n{SURE}"
        rows = [
            [cb("Да, отклонить и забанить", adm(SECTION, "banok", payout_id), "danger")],
            [cb("Нет", adm(SECTION, "item", payout_id))],
        ]
    elif confirm == "sent" and payout.held_at is None:
        text = f"{text}\n\n{CONFIRM_SENT}"
        rows = [
            [cb("✅ Да, отправить сейчас", adm(SECTION, "sentok", payout_id), "danger")],
            [cb("⬅️ Назад", adm(SECTION, "item", payout_id))],
        ]
    return panel(text, rows)


async def _handle_claim(ctx: Ctx, payout_id: int, *, held: bool) -> Rendered:
    done = await ctx.uow.wallet.claim_payout(payout_id, utc_now(), held=held)
    payout = await ctx.uow.wallet.payout(payout_id)
    if done and payout is not None:
        await record_game_payout(ctx.uow, payout)
        await _note(ctx, "payout_sent", payout)
        await ctx.uow.commit()
        await notify_handled(ctx.uow, ctx.bot, payout_id)
    elif payout is not None and payout.status == "new":  # it still waits: a refund stopped it
        screen = await _request(ctx, payout_id)
        screen.toast = HELD
        return screen
    screen = await payouts_panel(ctx, "new")
    screen.toast = "Отмечено: отправлено" if done else HANDLED
    return screen


@section(SECTION)
async def payouts_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "sent":
        payout = await ctx.uow.wallet.payout(data.item_id)
        if payout is not None and payout.status == "new" and payout.held_at is None:
            if payout.id in await warnings(ctx.uow, [payout], ctx.config.tz):
                return await _request(ctx, data.item_id, confirm="sent")
        return await _handle_claim(ctx, data.item_id, held=False)
    if data.action in ("sentok", "already"):
        return await _handle_claim(ctx, data.item_id, held=data.action == "already")
    if data.action in ("item", "ban"):
        return await _request(ctx, data.item_id, confirm="ban" if data.action == "ban" else None)
    if data.action in ("reject", "banok"):
        toast = await _handle_reject(ctx, data.item_id, ban=data.action == "banok")
        screen = await payouts_panel(ctx, "new")
        screen.toast = toast
        return screen
    page = max(data.page - 1, 0)
    status = data.value if data.value in TITLES else "new"
    return await payouts_panel(ctx, status, page=page)
