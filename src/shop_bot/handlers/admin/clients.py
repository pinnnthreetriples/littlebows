import asyncio
import secrets
from collections import deque
from typing import Any

from aiogram.types import Message

from shop_bot.db.models.shop import User
from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    home,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb, nav_row
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.users import BalanceLimit, InsufficientFunds
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark
from shop_bot.services.ledger import NOTE_MAX
from shop_bot.services.notify import to_client
from shop_bot.services.pagination import page_count
from shop_bot.services.pricing import CENTS, parse_money, usd
from shop_bot.services.render import BtnSpec, Rendered, Rows

FIND_PROMPT = "Пришлите ID пользователя или его @тег."
PER_PAGE = 10
BALANCE_PROMPT = (
    "Пришлите, на сколько долларов изменить баланс: «10» — начислить, «-2.5» — списать. "
    "Покупатель получит уведомление."
)
# One manual change is at most $100 000, the top-up limit: a typo never mints millions.
MANUAL_MAX = 100_000 * CENTS
STALE = "Кнопка устарела: это изменение уже применено или отменено. Откройте пользователя заново."
# Reading and clearing the pending change is one step: a double tap applies it once. The used
# nonces are remembered too: aiogram's update_data is read-modify-write, so a concurrent update
# of the same chat can write the cleared change back into the FSM data.
_pending_lock = asyncio.Lock()
_used: deque[str] = deque(maxlen=1000)
REASON_PROMPT = (
    "Укажите причину изменения баланса (например, «компенсация»): её увидят только админы "
    "в журнале движений. Или нажмите «Без комментария»."
)


async def client_panel(ctx: Ctx, user: User) -> Rendered:
    lines = [
        f"Пользователь {user.first_name or '—'}",
        f"ID: {user.id}",
        f"Тег: @{user.username}" if user.username else "Тег: —",
        f"Баланс: {usd(user.balance_cents)}",
        f"Покупок: {await ctx.uow.orders.count_for(user.id)}",
        f"Приглашено: {await ctx.uow.users.referrals_count(user.id)}, "
        f"заработано на рефералах: {usd(user.ref_earned_cents)}",
        *(
            [f"Долг: {usd(user.debt_cents)} — спишется с ближайших поступлений"]
            if user.debt_cents
            else []
        ),
        f"Пришёл: {user.source or '—'}, с нами с {user.created_at:%d.%m.%Y}",
    ]
    rows = [
        [cb("💰 Изменить баланс", adm("clients", "balance", user.id), "primary")],
        [cb("📜 Движения баланса", adm("ledger", "list", user.id))],
        [BtnSpec("💬 Написать", url=f"tg://user?id={user.id}")],
        [cb("⬅️ К списку пользователей", adm("clients"))],
    ]
    return panel("\n".join(lines), rows)


async def _ask(ctx: Ctx, kind: str, prompt: str, user_id: int = 0) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, "user_id": user_id})
    cancel = adm("clients", "item", user_id) if user_id else adm("clients")
    return panel(prompt, [[cb("Отмена", cancel)]])


def _list_label(user: User, purchases: int) -> str:
    name = user.first_name or "—"
    tag = f" · @{user.username}" if user.username else ""
    return f"{name}{tag} · 🛒 {purchases} · {usd(user.balance_cents)}"


async def list_panel(ctx: Ctx, page_no: int) -> Rendered:
    total = await ctx.uow.stats.users_since(None)
    pages = page_count(total, PER_PAGE)
    page = min(max(page_no, 1), pages)
    users = await ctx.uow.users.newest(PER_PAGE, (page - 1) * PER_PAGE)
    purchases = await ctx.uow.orders.counts_for([u.id for u in users])
    rows: Rows = [[cb("🔎 Найти по ID или @тегу", adm("clients", "find"))]]
    rows += [
        [cb(_list_label(u, purchases.get(u.id, 0)), adm("clients", "item", u.id))] for u in users
    ]
    if pages > 1:
        prev_page = pages if page == 1 else page - 1
        next_page = 1 if page == pages else page + 1
        rows.append(
            nav_row(page, pages, adm("clients", page=prev_page), adm("clients", page=next_page))
        )
    rows.append([cb("⬅️ В админку", home())])
    text = (
        f"👥 Пользователи: {total} — все, кто хоть раз нажал /start. "
        f"Из них купили: {await ctx.uow.stats.buyers()}.\n"
        "В строке: имя · тег · 🛒 покупок · баланс. Новые сверху. "
        "Нажмите на пользователя, чтобы открыть его."
    )
    return panel(text if total else "👥 Пользователей пока нет.", rows)


@section("clients")
async def clients_section(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.action == "list":
        return await list_panel(ctx, data.page)
    if data.action == "find":
        return await _ask(ctx, "client_find", FIND_PROMPT)
    user = await ctx.uow.users.get(data.item_id)
    if user is None:
        raise Notice("Пользователь не найден.")
    if data.action == "balance":
        return await _ask(ctx, "client_balance", BALANCE_PROMPT, user.id)
    if data.action != "nonote":
        await ctx.put(balance_change=None)  # «Отмена» or any other step drops the change
        return await client_panel(ctx, user)
    delta = await _take_pending(ctx, user.id, data.value)
    if delta is None:
        raise Notice(STALE)
    await _change_balance(ctx, user, delta, None)
    return await client_panel(ctx, user)


@on_input("client_find")
async def on_find(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await ctx.uow.users.find(message.text or "")
    if user is None:
        raise Notice("Не нашёл такого пользователя. Он должен хотя бы раз нажать /start.")
    await finish_input(ctx)
    await show(message, await client_panel(ctx, user), ctx.bot)


async def _take_pending(ctx: Ctx, user_id: int, nonce: object) -> int | None:
    """The change waiting for its reason, consumed: None when it is gone or not this one.

    Kept apart from admin_input, which every admin button clears before its section runs."""
    async with _pending_lock:
        pending = await ctx.get("balance_change") or {}
        if not nonce or nonce in _used:
            return None
        if pending.get("user_id") != user_id or pending.get("nonce") != nonce:
            return None
        _used.append(str(nonce))
        await ctx.put(balance_change=None)
        await finish_input(ctx)
        return int(pending["delta"])


@on_input("client_balance")
async def on_balance(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await ctx.uow.users.get(int(payload["user_id"]))
    if user is None:
        raise Notice("Пользователь не найден.")
    raw = (message.text or "").strip()
    delta = -parse_money(raw[1:]) if raw.startswith(("-", "−")) else parse_money(raw)
    if delta == 0:
        raise Notice("Сумма не может быть нулевой.")
    if abs(delta) > MANUAL_MAX:
        raise Notice(f"Не больше {usd(MANUAL_MAX)} за одно изменение.")
    if -delta > user.balance_cents:
        raise Notice(f"Нельзя списать больше, чем на балансе ({usd(user.balance_cents)}).")
    nonce = secrets.token_hex(4)
    await ctx.put(
        admin_input={"kind": "client_balance_note", "user_id": user.id, "nonce": nonce},
        balance_change={"user_id": user.id, "delta": delta, "nonce": nonce},
    )
    skip = cb("Без комментария", adm("clients", "nonote", user.id, value=nonce), "primary")
    await show(
        message,
        panel(REASON_PROMPT, [[skip], [cb("Отмена", adm("clients", "item", user.id))]]),
        ctx.bot,
    )


@on_input("client_balance_note")
async def on_balance_note(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    user = await ctx.uow.users.get(int(payload["user_id"]))
    if user is None:
        raise Notice("Пользователь не найден.")
    note = (message.text or "").strip()
    if not note or len(note) > NOTE_MAX:
        raise Notice(f"Причина — от 1 до {NOTE_MAX} символов.")
    delta = await _take_pending(ctx, user.id, payload.get("nonce"))
    if delta is None:
        raise Notice(STALE)
    await _change_balance(ctx, user, delta, note)
    await show(message, await client_panel(ctx, user), ctx.bot)


async def _change_balance(ctx: Ctx, user: User, delta: int, note: str | None) -> None:
    """The admin's manual change, recorded with who made it and why; the client is told."""
    try:
        await ctx.uow.users.add_balance(
            user.id, delta, kind="admin", admin_id=ctx.user_id, note=note
        )
    except InsufficientFunds:
        raise Notice(
            f"Нельзя списать больше, чем на балансе ({usd(user.balance_cents)})."
        ) from None
    except BalanceLimit:
        raise Notice("Слишком большая сумма для баланса.") from None
    await ctx.uow.commit()
    await ctx.uow.refresh(user)
    text = (
        mark("Ваш баланс пополнен на {amount}. Сейчас: {balance}.")
        if delta >= 0
        else mark("Ваш баланс уменьшен на {amount}. Сейчас: {balance}.")
    )
    await to_client(
        ctx.bot, ctx.uow, user.id, text, amount=usd(abs(delta)), balance=usd(user.balance_cents)
    )
