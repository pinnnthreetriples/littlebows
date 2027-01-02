"""Typed text inputs for the main-admin «🤝 Сотрудники» panel (all locked by main_only.py)."""

from typing import Any

from aiogram.types import Message, MessageOriginUser

from shop_bot.handlers.admin.common import on_input, panel
from shop_bot.handlers.admin.staff import LINKS_PER_PAGE, _card, _fx_panel, _get_staff
from shop_bot.handlers.admin.staff_subview import links_list_panel
from shop_bot.handlers.admin.staff_view import staff_cfg_panel, stf
from shop_bot.handlers.context import Ctx, finish_input
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.services import admin_journal
from shop_bot.services.errors import Notice
from shop_bot.services.identity import GUEST_MIN
from shop_bot.services.pagination import paginate
from shop_bot.services.staff.codes import validate_code
from shop_bot.services.staff.payouts import manual_adjust, pay_salary
from shop_bot.services.staff.reports import fmt_usd, parse_pct_bps, parse_usd_micros

STARS_FX_BOUNDS = (1_000, 100_000)
CRYPTO_FEE_BOUNDS = (0, 2_000)


def _parse_int(raw: str, low: int, high: int, label: str) -> int:
    text = raw.strip()
    if not text.isdigit():
        raise Notice(f"{label}: введите целое число от {low} до {high}.")
    value = int(text)
    if not low <= value <= high:
        raise Notice(f"{label}: допустимо от {low} до {high}.")
    return value


@on_input("staff_add")
async def on_staff_add(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    parts = [p.strip() for p in (message.text or "").split("|")]
    name = parts[0] if parts else ""
    if not name or len(name) > 64:
        raise Notice("Укажите имя сотрудника (до 64 символов).")
    r_shop = parse_pct_bps(parts[1]) if len(parts) > 1 and parts[1] else 0
    r_games = parse_pct_bps(parts[2]) if len(parts) > 2 and parts[2] else r_shop
    if r_shop is None or r_games is None:
        raise Notice("Процент должен быть числом от 0 до 100 (например: Иван | 50 | 20).")
    member = await ctx.uow.staff.create(name, rate_shop_bps=r_shop, rate_games_bps=r_games)
    admin_journal.note(ctx.uow, ctx.user_id, "staff_add", member.name)
    await finish_input(ctx)
    await show(message, await _card(ctx, member.id, "pay", "✅ Сотрудник создан."), ctx)


@on_input("staff_rate_shop")
async def on_rate_shop(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    bps = parse_pct_bps(message.text or "")
    if bps is None:
        raise Notice("Введите процент от 0 до 100 (например: 50 или 12.5).")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    member.rate_shop_bps = bps
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: магазин {bps} bps")
    await finish_input(ctx)
    await show(message, staff_cfg_panel(member, note="✅ Ставка магазина обновлена."), ctx)


@on_input("staff_rate_games")
async def on_rate_games(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    bps = parse_pct_bps(message.text or "")
    if bps is None:
        raise Notice("Введите процент от 0 до 100 (например: 20).")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    member.rate_games_bps = bps
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: игры {bps} bps")
    await finish_input(ctx)
    await show(message, staff_cfg_panel(member, note="✅ Ставка игр обновлена."), ctx)


@on_input("staff_hold")
async def on_hold(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    days = _parse_int(message.text or "", 0, 60, "Холд Stars (дней)")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    member.stars_hold_days = days
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: холд Stars {days}д")
    await finish_input(ctx)
    await show(message, staff_cfg_panel(member, note="✅ Холд Stars обновлён."), ctx)


@on_input("staff_chold")
async def on_chold(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    hours = _parse_int(message.text or "", 0, 168, "Холд Crypto (часов)")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    member.crypto_hold_hours = hours
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: холд Crypto {hours}ч")
    await finish_input(ctx)
    await show(message, staff_cfg_panel(member, note="✅ Холд Crypto обновлён."), ctx)


@on_input("staff_window")
async def on_window(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    days = _parse_int(message.text or "", 0, 3650, "Окно атрибуции")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    member.window_days = days or None
    admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: окно {days or '∞'}")
    await finish_input(ctx)
    await show(message, staff_cfg_panel(member, note="✅ Окно атрибуции обновлено."), ctx)


async def _resolve_tg_target(ctx: Ctx, message: Message) -> tuple[int, str]:
    raw = (message.text or "").strip()
    origin = message.forward_origin
    if isinstance(origin, MessageOriginUser):
        u = origin.sender_user
        tg_id = u.id
        desc = f"{u.first_name or '—'}" + (f" (@{u.username})" if u.username else "")
    elif raw.isdigit():
        tg_id = int(raw)
        if not 0 < tg_id < GUEST_MIN:
            raise Notice("Неверный диапазон Telegram ID (гостевые и нулевые ID запрещены).")
        user = await ctx.uow.users.get(tg_id)
        desc = (
            f"{user.first_name or '—'}" + (f" (@{user.username})" if user.username else "")
            if user is not None
            else "ещё не запускал бота"
        )
    else:
        matches = await ctx.uow.users.find_by_username(raw)
        if not matches:
            raise Notice(
                "Пользователь не найден. Пришлите числовой Telegram ID или перешлите сообщение."
            )
        if len(matches) > 1:
            ids = ", ".join(str(u.id) for u in matches[:5])
            raise Notice(
                f"Найдено несколько аккаунтов с этим @тегом (ID: {ids}). "
                "Привязка по @тегу отменена — пришлите точный числовой Telegram ID."
            )
        user = matches[0]
        tg_id = user.id
        desc = f"{user.first_name or '—'}" + (f" (@{user.username})" if user.username else "")
    if not 0 < tg_id < GUEST_MIN:
        raise Notice("Неверный диапазон Telegram ID.")
    return tg_id, desc


@on_input("staff_tg")
async def on_tg(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    member = await _get_staff(ctx, int(payload["staff_id"]))
    if (message.text or "").strip() == "0":
        member.telegram_id = None
        admin_journal.note(ctx.uow, ctx.user_id, "staff_edit", f"{member.name}: tg=None")
        await finish_input(ctx)
        await show(message, staff_cfg_panel(member, note="✅ Telegram отвязан."), ctx)
        return
    tg_id, desc = await _resolve_tg_target(ctx, message)
    other = await ctx.uow.staff.by_telegram(tg_id)
    if other is not None and other.id != member.id:
        raise Notice(f"Этот Telegram уже привязан к сотруднику «{other.name}».")
    await finish_input(ctx)
    text = (
        f"👤 Подтвердите привязку кабинета /staff\n\n"
        f"Сотрудник: {member.name}\n"
        f"Telegram ID: {tg_id}\n"
        f"Профиль в базе: {desc}\n\n"
        "После подтверждения этот аккаунт сможет видеть статистику и ссылки сотрудника."
    )
    rows = [
        [cb(f"✅ Привязать ID {tg_id}", stf("tgok", member.id, value=str(tg_id)), "success")],
        [cb("⬅️ Отмена", stf("cfg", member.id))],
    ]
    await show(message, panel(text, rows), ctx)


@on_input("staff_link_add")
async def on_link_add(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    raw_code, _, title = (message.text or "").partition("|")
    code = validate_code(raw_code)
    if await ctx.uow.staff.link_by_code(code) is not None:
        raise Notice(f"Ссылка с кодом «{code}» уже существует.")
    member = await _get_staff(ctx, int(payload["staff_id"]))
    await ctx.uow.staff.create_link(member.id, code, title.strip())
    admin_journal.note(ctx.uow, ctx.user_id, "staff_link", f"{member.name}: +{code}")
    await finish_input(ctx)
    page = paginate(await ctx.uow.staff.links_of(member.id), 1, LINKS_PER_PAGE)
    await show(
        message, links_list_panel(member, page.items, page=page.number, pages=page.total), ctx
    )


@on_input("staff_payout")
async def on_payout(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    amount_raw, _, note = (message.text or "").partition("|")
    micros = parse_usd_micros(amount_raw)
    if micros is None or micros <= 0:
        raise Notice("Неверная сумма. Пример: 25.50 или 25.50 | USDT")
    staff_id = int(payload["staff_id"])
    await pay_salary(ctx.uow, staff_id, micros, note.strip())
    await finish_input(ctx)
    await show(
        message, await _card(ctx, staff_id, "pay", f"✅ Выплата {fmt_usd(micros)} записана."), ctx
    )


@on_input("staff_adjust")
async def on_adjust(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    amount_raw, _, note = (message.text or "").partition("|")
    micros = parse_usd_micros(amount_raw)
    if micros is None or micros == 0:
        raise Notice("Формат: +10 | премия или -5.50 | причина")
    staff_id = int(payload["staff_id"])
    await manual_adjust(ctx.uow, staff_id, micros, note.strip() or "ручная правка")
    await finish_input(ctx)
    await show(
        message,
        await _card(
            ctx, staff_id, "pay", f"✅ Корректировка {fmt_usd(micros, signed=True)} записана."
        ),
        ctx,
    )


@on_input("staff_fx")
async def on_fx(message: Message, ctx: Ctx, _payload: dict[str, Any]) -> None:
    parts = (message.text or "").split()
    if len(parts) != 3:
        raise Notice(
            "Нужно 3 целых числа: вход_микро$ выход_микро$ комиссия_bps (пример: 13000 15000 300)"
        )
    s_in = _parse_int(parts[0], *STARS_FX_BOUNDS, "Вход 1 ⭐")
    s_out = _parse_int(parts[1], *STARS_FX_BOUNDS, "Вывод 1 ⭐")
    fee = _parse_int(parts[2], *CRYPTO_FEE_BOUNDS, "Комиссия CryptoBot")
    await ctx.uow.settings.set("staff_stars_in_micros", str(s_in))
    await ctx.uow.settings.set("staff_stars_out_micros", str(s_out))
    await ctx.uow.settings.set("staff_crypto_fee_bps", str(fee))
    await finish_input(ctx)
    await show(message, await _fx_panel(ctx), ctx)
