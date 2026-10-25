from typing import Any

from aiogram.types import Message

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
from shop_bot.services.admin_specs import SPECS, Field, Spec, parse_value, show_value
from shop_bot.services.errors import Notice
from shop_bot.services.pagination import paginate
from shop_bot.services.promo import check_code_length, check_discount
from shop_bot.services.render import Rendered, Rows

PER_PAGE = 8
ENABLED = "✅ Включён: покупатели могут его ввести."
DISABLED = "⏸ Выключен: покупатели его не введут. Настройте и нажмите «✅ Включить»."


def _spec(key: str) -> Spec:
    if key not in SPECS:
        raise Notice("Раздел не найден.")
    return SPECS[key]


def _field(spec: Spec, name: str) -> Field:
    return next(f for f in spec.fields if f.name == name)


async def _items(ctx: Ctx, spec: Spec) -> list[Any]:
    return await ctx.uow.generic.list(spec.model, {}, spec.order)


async def list_panel(ctx: Ctx, spec: Spec, page_no: int) -> Rendered:
    items = await _items(ctx, spec)
    page = paginate(items, page_no, PER_PAGE)
    rows: Rows = [
        [cb(spec.label(o), adm("crud", "item", o.id, value=spec.key))] for o in page.items
    ]
    if page.total > 1:
        prev_page, next_page = max(1, page.number - 1), min(page.total, page.number + 1)
        rows.append(
            nav_row(
                page.number,
                page.total,
                adm("crud", "list", 0, prev_page, spec.key),
                adm("crud", "list", 0, next_page, spec.key),
            )
        )
    rows.append([cb("➕ Добавить", adm("crud", "add", value=spec.key), "success")])
    rows.append([cb("⬅️ Назад", home())])
    return panel(f"{spec.title}: {len(items)}.", rows)


def item_panel(spec: Spec, obj: Any) -> Rendered:
    lines = [f"{f.label}: {show_value(f, getattr(obj, f.name))}" for f in spec.fields]
    rows: Rows = [
        [cb(f"✏️ {f.label}", adm("crud", "field", obj.id, value=f"{spec.key}.{f.name}"))]
        for f in spec.fields
    ]
    if spec.toggle:
        on = getattr(obj, spec.toggle)
        lines.insert(0, ENABLED if on else DISABLED)
        switch = "⏸ Выключить" if on else "✅ Включить"
        rows.append([cb(switch, adm("crud", "toggle", obj.id, value=spec.key))])
    if spec.order:
        rows.append(
            [
                cb("↑ Выше", adm("crud", "up", obj.id, value=spec.key)),
                cb("↓ Ниже", adm("crud", "down", obj.id, value=spec.key)),
            ]
        )
    rows.append([cb("🗑 Удалить", adm("crud", "del", obj.id, value=spec.key), "danger")])
    rows.append([cb("⬅️ К списку", adm("crud", "list", value=spec.key))])
    return panel("\n".join(lines), rows)


async def _reorder(ctx: Ctx, spec: Spec, obj: Any, delta: int) -> None:
    items = await _items(ctx, spec)
    index = items.index(obj)
    target = index + delta
    if 0 <= target < len(items):
        items[index], items[target] = items[target], items[index]
        for position, item in enumerate(items):
            item.sort = position


async def _get(ctx: Ctx, spec: Spec, item_id: int) -> Any:
    obj = await ctx.uow.generic.get(spec.model, item_id)
    if obj is None:
        raise Notice("Запись не найдена.")
    return obj


@section("crud")
async def crud_section(ctx: Ctx, data: AdmCb) -> Rendered:
    spec_key, _, field_name = data.value.partition(".")
    spec = _spec(spec_key)
    if data.action == "list":
        return await list_panel(ctx, spec, data.page)
    if data.action == "add":
        obj = await ctx.uow.generic.add(spec.model(**spec.defaults()))
        return item_panel(spec, obj)
    obj = await _get(ctx, spec, data.item_id)
    return await _item_action(ctx, spec, obj, data, field_name)


async def _item_action(ctx: Ctx, spec: Spec, obj: Any, data: AdmCb, field_name: str) -> Rendered:
    if data.action == "field":
        return await _ask_field(ctx, spec, obj, _field(spec, field_name))
    if data.action == "choice":
        choices = list(_field(spec, field_name).choices)
        setattr(obj, field_name, choices[min(data.page, len(choices)) - 1] or None)
    elif data.action == "toggle" and spec.toggle:
        setattr(obj, spec.toggle, not getattr(obj, spec.toggle))
    elif data.action in {"up", "down"} and spec.order:
        await _reorder(ctx, spec, obj, -1 if data.action == "up" else 1)
    elif data.action == "del":
        sure = [
            [cb("Да, удалить", adm("crud", "delok", obj.id, value=spec.key), "danger")],
            [cb("Нет", adm("crud", "item", obj.id, value=spec.key))],
        ]
        return panel(f"Удалить «{spec.label(obj)}»?", sure)
    elif data.action == "delok":
        await ctx.uow.generic.delete(obj)
        return await list_panel(ctx, spec, 1)
    return item_panel(spec, obj)


async def _ask_field(ctx: Ctx, spec: Spec, obj: Any, f: Field) -> Rendered:
    back = adm("crud", "item", obj.id, value=spec.key)
    if f.choices:
        rows = [
            [cb(label, adm("crud", "choice", obj.id, i, f"{spec.key}.{f.name}"))]
            for i, label in enumerate(f.choices.values(), start=1)
        ]
        return panel(f"{f.label}:", [*rows, [cb("⬅️ Назад", back)]])
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(
        admin_input={"kind": "crud_field", "spec": spec.key, "field": f.name, "item_id": obj.id}
    )
    current = show_value(f, getattr(obj, f.name))
    text = f"{f.label}. Сейчас: {current}\nПришлите новое значение. {f.hint}".strip()
    return panel(text, [[cb("Отмена", back)]])


@on_input("crud_field")
async def on_crud_field(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    spec = _spec(str(payload["spec"]))
    f = _field(spec, str(payload["field"]))
    obj = await _get(ctx, spec, int(payload["item_id"]))
    value = parse_value(f, message.text or "")
    if spec.key == "promo" and f.name == "code":
        check_code_length(str(value))
        twin = await ctx.uow.promos.by_code(str(value))
        if twin is not None and twin.id != obj.id:
            raise Notice("Такой промокод уже есть.")
    if spec.key == "promo" and f.name == "value":
        check_discount(obj.kind, value)
    setattr(obj, f.name, value)
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, item_panel(spec, obj), ctx.bot)
