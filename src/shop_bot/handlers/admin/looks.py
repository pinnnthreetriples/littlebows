from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import (
    AdminInput,
    adm,
    finish_input,
    on_input,
    panel,
    section,
)
from shop_bot.handlers.context import Ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import PLAIN, cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb, NoopCb
from shop_bot.services.actions import STYLE_LABELS
from shop_bot.services.entities import custom_emoji_of
from shop_bot.services.errors import Notice
from shop_bot.services.limits import button_problem
from shop_bot.services.looks import (
    DEFAULT_TEXTS,
    LOOK_SCREENS,
    LOOKS,
    icon_key,
    look_text,
    resolve,
    style_key,
    text_key,
)
from shop_bot.services.render import Rendered, Rows

ENTITY_NOTE = "Если у отдельного товара задан свой цвет в его карточке, он важнее этого."


async def _back(ctx: Ctx, key: str, screen_id: int) -> str:
    screen = await ctx.uow.screens.by_id(screen_id) if screen_id else None
    if screen is None:
        screen = await ctx.uow.screens.get(LOOK_SCREENS.get(key, ("",))[0])
    if screen is None:
        return adm("screens")
    return EditCb(action="buttons", screen_id=screen.id).pack()


def _l(action: str, key: str, screen_id: int, extra: str = "") -> str:
    return adm("looks", action, screen_id, value=f"{key}.{extra}" if extra else key)


async def item_panel(ctx: Ctx, key: str, screen_id: int) -> Rendered:
    settings = await ctx.uow.settings.all()
    style, icon = resolve(settings, key)
    text = look_text(settings, key) or LOOKS[key]
    rows: Rows = [[cb(text, NoopCb().pack(), style, icon)]]
    if key in DEFAULT_TEXTS:
        rows.append([cb("✏️ Текст кнопки", _l("text", key, screen_id))])
    rows += [
        [cb(label, _l("set", key, screen_id, name or PLAIN), name or PLAIN)]
        for name, label in STYLE_LABELS.items()
    ]
    rows.append([cb("😀 Иконка", _l("icon", key, screen_id))])
    if icon:
        rows.append([cb("Убрать иконку", _l("noicon", key, screen_id), "danger")])
    rows.append([cb("⬅️ К кнопкам экрана", await _back(ctx, key, screen_id))])
    current = STYLE_LABELS.get(style or "", "обычная")
    note = ENTITY_NOTE if key == "items" else ""
    info = f"{LOOKS[key]}. Первая строка — образец.\nЦвет: {current}, иконка: "
    info += f"{'есть' if icon else 'нет'}\n{note}"
    return panel(info.strip(), rows)


async def _ask(ctx: Ctx, kind: str, key: str, screen_id: int, prompt: str) -> Rendered:
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": kind, "key": key, "screen_id": screen_id})
    return panel(prompt, [[cb("Отмена", _l("item", key, screen_id))]])


@section("looks")
async def looks_section(ctx: Ctx, data: AdmCb) -> Rendered:
    key, _, style = data.value.partition(".")
    if key not in LOOKS:
        raise Notice("Откройте нужный экран в разделе «Экраны и кнопки».")
    sid = data.item_id
    if data.action == "set":
        await ctx.uow.settings.set(style_key(key), "" if style == PLAIN else style)
    elif data.action == "noicon":
        await ctx.uow.settings.set(icon_key(key), "")
    elif data.action == "icon":
        prompt = "Пришлите один премиум-эмодзи — он появится на этой кнопке."
        return await _ask(ctx, "look_icon", key, sid, prompt)
    elif data.action == "text" and key in DEFAULT_TEXTS:
        prompt = (
            f"Пришлите новый текст кнопки, например «⬅️ Назад» или «Дальше ➡️». "
            f"Пришлите «-», чтобы вернуть «{DEFAULT_TEXTS[key]}»; если у кнопки есть иконка, "
            "останется только иконка."
        )
        return await _ask(ctx, "look_text", key, sid, prompt)
    return await item_panel(ctx, key, sid)


@on_input("look_icon")
async def on_look_icon(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["key"])
    emoji_id = custom_emoji_of(message)
    if emoji_id is None:
        raise Notice("Это не премиум-эмодзи. Пришлите эмодзи из набора Telegram Premium.")
    await ctx.uow.settings.set(icon_key(key), emoji_id)
    await finish_input(ctx)
    await show(message, await item_panel(ctx, key, int(payload.get("screen_id") or 0)), ctx.bot)


@on_input("look_text")
async def on_look_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["key"])
    text = (message.text or "").strip()
    if text in {"-", "—"}:
        text = ""
    elif problem := button_problem(text):
        raise Notice(problem)
    await ctx.uow.settings.set(text_key(key), text)
    await finish_input(ctx)
    await show(message, await item_panel(ctx, key, int(payload.get("screen_id") or 0)), ctx.bot)
