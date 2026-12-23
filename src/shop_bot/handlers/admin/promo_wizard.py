"""Making a promo code, one question per step with ready buttons and an own value, and changing
the terms of an existing one: the same step screens serve both.

The code being made is a draft kept in the admin's FSM data until «✅ Создать»; editing a code
saves each answer straight into it (`item_id` is the code; 0 is the draft)."""

from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

from aiogram.types import Message

from shop_bot.db.models.shop import PromoCode
from shop_bot.handlers.admin.common import AdminInput, finish_input, on_input, panel, section
from shop_bot.handlers.admin.promo_steps import (
    ASKS,
    FIELD_OF,
    QUESTIONS,
    ROWS,
    STEPS,
    typed,
    value_of,
)
from shop_bot.handlers.admin.promo_text import Terms, field_text, terms_lines
from shop_bot.handlers.admin.promos import card_panel, main_panel, promo_cb, wizard_cb
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admin_journal, main_only
from shop_bot.services import promo as codes
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.render import Rendered

DRAFT = "promo_draft"
Handler = Callable[[Ctx, AdmCb], Awaitable[Rendered]]


def _stamp(value: str | None) -> datetime | None:
    return None if value is None else datetime.fromisoformat(value)


async def _promo(ctx: Ctx, item_id: int) -> PromoCode:
    """The code whose terms change: a big discount's terms are the main admin's."""
    promo = await ctx.uow.promos.get(item_id)
    if promo is None or promo.owner_id is not None:
        raise Notice("Промокод не найден.")
    main_only.require_discount(ctx.config, ctx.user_id, promo.percent)
    return promo


async def _values(ctx: Ctx, item_id: int) -> dict[str, Any]:
    """The draft, or the terms of code `item_id` in the draft's shape (its end as an ISO text)."""
    if not item_id:
        return dict(await ctx.get(DRAFT) or {})
    promo = await _promo(ctx, item_id)
    return {
        "code": promo.code,
        "percent": promo.percent,
        "scopes": list(promo.scopes),
        "max_uses": promo.max_uses,
        "per_user": promo.per_user,
        "expires_at": promo.expires_at.isoformat() if promo.expires_at else None,
    }


async def _store(ctx: Ctx, item_id: int, **changes: Any) -> None:
    main_only.require_discount(ctx.config, ctx.user_id, changes.get("percent"))
    if not item_id:
        await ctx.put(**{DRAFT: {**await _values(ctx, 0), **changes}})
        return
    promo = await _promo(ctx, item_id)
    for field, value in changes.items():
        label, before = field_text(field, getattr(promo, field), ctx.config.tz)
        setattr(promo, field, _stamp(value) if field == "expires_at" else value)
        _, after = field_text(field, getattr(promo, field), ctx.config.tz)
        target = f"{promo.code}: {label}"
        admin_journal.changed(ctx.uow, ctx.user_id, "promo_edit", target, before, after)


def _summary(values: dict[str, Any], ctx: Ctx) -> str:
    terms = Terms(
        values.get("percent"),
        values.get("scopes", []),
        values.get("max_uses"),
        values.get("per_user"),
        _stamp(values.get("expires_at")),
    )
    lines = terms_lines(terms, utc_now(), ctx.config.tz)
    return "\n".join(["Новый промокод", f"Код: {values.get('code', '—')}", *lines])


async def _expect(ctx: Ctx, field: str, item_id: int) -> None:
    """The admin's next message is the value of `field`."""
    await ctx.state.set_state(AdminInput.value)
    payload = {"kind": "promo_field", "field": field, "item_id": item_id}
    await ctx.put(admin_input=payload)


async def step_panel(ctx: Ctx, step: str, item_id: int) -> Rendered:
    values = await _values(ctx, item_id)
    stop = [cb("Отмена", promo_cb("item", item_id) if item_id else wizard_cb("cancel"))]
    if step == "summary":
        return panel(
            _summary(values, ctx), [[cb("✅ Создать", wizard_cb("create"), "success")], stop]
        )
    if step == "code":
        await _expect(ctx, "code", 0)  # a code is typed as well as generated
    values["top"] = main_only.top_discount(ctx.config, ctx.user_id)  # for the ready percents
    head = "" if item_id else f"Шаг {STEPS.index(step) + 1} из {len(STEPS) - 1}. "
    return panel(f"{head}{QUESTIONS[step]}", [*ROWS[step](item_id, values), stop])


async def _after(ctx: Ctx, field: str, item_id: int) -> Rendered:
    """The screen once `field` is saved: the next step of the wizard, or back to the code's card
    (the limits are two questions: after the total comes the per-user one)."""
    if not item_id:
        current = next(step for step, name in FIELD_OF.items() if name == field)
        return await step_panel(ctx, STEPS[STEPS.index(current) + 1], 0)
    if field == "max_uses":
        return await step_panel(ctx, "per_user", item_id)
    return await card_panel(ctx, await _promo(ctx, item_id))


@on_input("promo_field")
async def on_field(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    item_id = int(payload["item_id"])
    field, value = await typed(ctx, str(payload["field"]), message.text or "")
    await _store(ctx, item_id, **{field: value})
    await finish_input(ctx)
    await show(message, await _after(ctx, field, item_id), ctx)


async def _start(ctx: Ctx, _data: AdmCb) -> Rendered:
    await ctx.put(**{DRAFT: {"scopes": list(codes.SCOPES), "max_uses": None, "per_user": 1}})
    return await step_panel(ctx, "code", 0)


async def _generate(ctx: Ctx, _data: AdmCb) -> Rendered:
    await _store(ctx, 0, code=await codes.generate(ctx.uow))
    return await _after(ctx, "code", 0)


async def _toggle_scope(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value not in codes.SCOPES:
        raise Notice("Такого раздела нет.")
    picked = (await _values(ctx, data.item_id)).get("scopes", [])
    changed = [key for key in codes.SCOPES if (key in picked) != (key == data.value)]
    await _store(ctx, data.item_id, scopes=changed)
    return await step_panel(ctx, "scopes", data.item_id)


async def _scopes_done(ctx: Ctx, data: AdmCb) -> Rendered:
    if not (await _values(ctx, data.item_id)).get("scopes"):
        raise Notice("Выберите хотя бы один раздел.")
    return await _after(ctx, "scopes", data.item_id)


async def _ask(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value not in ASKS:
        raise Notice("Нечего вводить.")
    await _expect(ctx, data.value, data.item_id)
    text = ASKS[data.value]
    if data.value == "percent" and main_only.top_discount(ctx.config, ctx.user_id) < 100:
        text = f"{text} {main_only.DISCOUNT}"
    return panel(text, [[cb("Отмена", wizard_cb("step", data.item_id, data.value))]])


async def _set(ctx: Ctx, data: AdmCb) -> Rendered:
    step, _, raw = data.value.partition("=")
    if step not in FIELD_OF or step in ("code", "scopes"):
        raise Notice("Это значение так не задаётся.")
    field, value = value_of(step, raw)
    await _store(ctx, data.item_id, **{field: value})
    return await _after(ctx, field, data.item_id)


async def _create(ctx: Ctx, _data: AdmCb) -> Rendered:
    draft = await _values(ctx, 0)
    code, percent, scopes = draft.get("code"), draft.get("percent"), draft.get("scopes")
    if not code or not percent or not scopes:
        raise Notice("Мастер устарел: начните создание заново.")
    main_only.require_discount(ctx.config, ctx.user_id, percent)
    if await ctx.uow.promos.by_code(code) is not None:
        raise Notice("Такой промокод уже есть.")
    promo = PromoCode(
        code=code,
        percent=percent,
        scopes=list(scopes),
        max_uses=draft.get("max_uses"),
        per_user=draft.get("per_user"),
        expires_at=_stamp(draft.get("expires_at")),
        active=True,
    )
    ctx.uow.add(promo)
    await ctx.uow.flush()
    admin_journal.note(ctx.uow, ctx.user_id, "promo_add", f"{promo.code}, {promo.percent}%")
    await ctx.put(**{DRAFT: None})
    return await card_panel(ctx, promo)


async def _step(ctx: Ctx, data: AdmCb) -> Rendered:
    if data.value not in STEPS:
        raise Notice("Шага нет.")
    return await step_panel(ctx, data.value, data.item_id)


async def _cancel(ctx: Ctx, _data: AdmCb) -> Rendered:
    await ctx.put(**{DRAFT: None})
    return await main_panel(ctx)


ACTIONS: dict[str, Handler] = {
    "new": _start,
    "gen": _generate,
    "scope": _toggle_scope,
    "scopes_ok": _scopes_done,
    "ask": _ask,
    "set": _set,
    "create": _create,
    "cancel": _cancel,
}


@section("promow")
async def wizard_section(ctx: Ctx, data: AdmCb) -> Rendered:
    return await ACTIONS.get(data.action, _step)(ctx, data)
