"""«🎬 Сценарии → ⚙️»: one scenario's card (name, steps, copy, delete) and the step-by-step picker
of its steps. The rules are services/games/scenario_rules.py, the Mini App's editor uses them too."""

from typing import Any

from aiogram.types import Message

from shop_bot.db.models.scenarios import NewbieScenario
from shop_bot.handlers.admin.common import (
    AdminInput,
    SectionHandler,
    adm,
    finish_input,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.games import scenario_rules as rules
from shop_bot.services.games.scenarios import EMPTY, KINDS, LABELS, TRY1, TRY3, VIDEO
from shop_bot.services.render import Rendered, Rows

CARD = "scn"
LIST = "st_scn"
DRAFT = "scn_draft"  # the picker's steps: {"id": scenario id or 0 for a new one, "title", "steps"}
PICKS = (TRY1, TRY3, EMPTY)


def steps_line(steps: list[str]) -> str:
    return " → ".join(LABELS.get(str(step), str(step)) for step in steps) or "—"


async def card(ctx: Ctx, scenario: NewbieScenario) -> Rendered:
    started, finished = (await ctx.uow.scenarios.totals()).get(scenario.id, (0, 0))
    state = "включён" if scenario.enabled else "выключен"
    lines = [
        f"🎬 {scenario.title}",
        steps_line(list(scenario.steps)),
        f"Статус: {state} · Начали {started} · Видео {finished}",
    ]
    rows: Rows = []
    if started:
        lines.append("🔒 Есть статистика — можно только копировать")
    else:
        rows += [
            [
                cb("✏️ Название", adm(CARD, "title", scenario.id)),
                cb("🧩 Шаги", adm(CARD, "steps", scenario.id)),
            ]
        ]
    rows.append([cb("📄 Копировать", adm(CARD, "copy", scenario.id))])
    if not started:
        rows[-1].append(cb("🗑 Удалить", adm(CARD, "del", scenario.id)))
    rows.append([cb("⬅️ Назад", adm(LIST))])
    return panel("\n".join(lines), rows)


def picker(draft: dict[str, Any]) -> Rendered:
    steps = list(draft["steps"])
    left = 1 + sum(KINDS[s][1] - 1 for s in steps)
    title = draft.get("title") or "Новый сценарий"
    text = f"🧩 Шаги «{title}»\n{steps_line(steps)}\n🎟 Попыток у игрока: {left}"
    rows: Rows = [[cb(LABELS[k], adm(CARD, "add", value=k)) for k in PICKS]]
    rows.append([cb("🎬 Готово", adm(CARD, "done"))])
    if steps:
        rows.append([cb("↩️ Убрать шаг", adm(CARD, "undo"))])
    back = adm(CARD, "card", draft["id"]) if draft["id"] else adm(LIST)
    rows.append([cb("Отмена", back)])
    return panel(text, rows)


def ask_title(scenario_id: int) -> Rendered:
    cancel = adm(CARD, "card", scenario_id) if scenario_id else adm(LIST)
    text = f"✏️ Название сценария — до {rules.TITLE_MAX} символов. Пришлите его сообщением."
    return panel(text, [[cb("Отмена", cancel)]])


async def _draft(ctx: Ctx) -> dict[str, Any]:
    draft = await ctx.get(DRAFT)
    if not draft:
        raise Notice("Выбор шагов устарел: откройте сценарий ещё раз.")
    return dict(draft)


async def _add(ctx: Ctx, data: AdmCb) -> Rendered:
    draft = await _draft(ctx)
    steps = [*draft["steps"], data.value]
    if data.value not in PICKS or len(steps) >= rules.MAX_STEPS:
        raise Notice(f"Шагов должно быть от {rules.MIN_STEPS} до {rules.MAX_STEPS}.")
    if at := rules.no_tries_at(steps):
        raise Notice(f"На шаге {at} у игрока не останется попыток.")
    draft["steps"] = steps
    await ctx.put(**{DRAFT: draft})
    return picker(draft)


async def _undo(ctx: Ctx, _data: AdmCb) -> Rendered:
    draft = await _draft(ctx)
    draft["steps"] = draft["steps"][:-1]
    await ctx.put(**{DRAFT: draft})
    return picker(draft)


async def _done(ctx: Ctx, _data: AdmCb) -> Rendered:
    draft = await _draft(ctx)
    steps = [*draft["steps"], VIDEO]
    if draft["id"]:
        scenario = await rules.update(ctx.uow, int(draft["id"]), steps=steps)
    else:
        scenario = await rules.create(ctx.uow, draft["title"], steps)
    await ctx.put(**{DRAFT: None})
    return await card(ctx, scenario)


async def _start_picker(ctx: Ctx, scenario_id: int, title: str | None) -> Rendered:
    draft = {"id": scenario_id, "title": title, "steps": []}
    await ctx.put(**{DRAFT: draft})
    return picker(draft)


async def _title(ctx: Ctx, data: AdmCb) -> Rendered:
    """«✏️ Название» of a scenario, or «➕ Новый сценарий» (item 0): its name comes first."""
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "scn_title", "id": data.item_id})
    return ask_title(data.item_id)


async def _steps(ctx: Ctx, data: AdmCb) -> Rendered:
    scenario = await rules.editable(ctx.uow, data.item_id)
    return await _start_picker(ctx, scenario.id, scenario.title)


async def _copy(ctx: Ctx, data: AdmCb) -> Rendered:
    return await card(ctx, await rules.copy(ctx.uow, data.item_id))


async def _ask_delete(ctx: Ctx, data: AdmCb) -> Rendered:
    scenario = await rules.editable(ctx.uow, data.item_id)
    rows = [[cb("🗑 Да, удалить", adm(CARD, "delok", scenario.id))]]
    rows.append([cb("⬅️ Нет", adm(CARD, "card", scenario.id))])
    return panel(f"🗑 Удалить сценарий «{scenario.title}»?", rows)


async def _delete(ctx: Ctx, data: AdmCb) -> Rendered:
    await rules.delete(ctx.uow, data.item_id)
    return panel("🗑 Сценарий удалён.", [[cb("⬅️ К сценариям", adm(LIST))]])


async def _card(ctx: Ctx, data: AdmCb) -> Rendered:
    return await card(ctx, await rules.scenario_of(ctx.uow, data.item_id))


ACTIONS: dict[str, SectionHandler] = {
    "add": _add,
    "undo": _undo,
    "done": _done,
    "title": _title,
    "new": _title,
    "steps": _steps,
    "copy": _copy,
    "del": _ask_delete,
    "delok": _delete,
}


@section(CARD)
async def card_section(ctx: Ctx, data: AdmCb) -> Rendered:
    return await ACTIONS.get(data.action, _card)(ctx, data)


@on_input("scn_title")
async def on_title(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    title = rules.checked_title(message.text or "")
    scenario_id = int(payload.get("id") or 0)
    if scenario_id:
        screen = await card(ctx, await rules.update(ctx.uow, scenario_id, title=title))
    else:
        screen = await _start_picker(ctx, 0, title)
    await finish_input(ctx)
    await show(message, screen, ctx.bot)
