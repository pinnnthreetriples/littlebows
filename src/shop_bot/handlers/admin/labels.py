"""Captions the bot puts before values on screens without a product, such as the profile."""

import json
from typing import Any

from aiogram.types import Message

from shop_bot.handlers.admin.common import (
    AdminInput,
    finish_input,
    on_input,
    panel,
    section,
    send_copy,
)
from shop_bot.handlers.context import Ctx, open_view
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.entities import custom_emoji_entities, load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from shop_bot.services.shop import LABELS, label


def ask(key: str, view: str) -> str:
    return AdmCb(section="labels", action="ask", value=f"{key}.{view}").pack()


@section("labels")
async def labels_section(ctx: Ctx, data: AdmCb) -> Rendered:
    key, _, view = data.value.partition(".")
    if data.action == "back":
        return await open_view(ctx, view)
    if key not in LABELS:
        raise Notice("Неизвестная подпись.")
    await ctx.state.set_state(AdminInput.value)
    await ctx.put(admin_input={"kind": "label", "label": key, "view": view})
    prompt = panel(
        f"Пришлите подпись вместо «{LABELS[key]}», можно с премиум-эмодзи.",
        [[cb("Отмена", AdmCb(section="labels", action="back", value=f".{view}").pack())]],
    )
    text, entities = await label(ctx.uow, key)
    await send_copy(ctx, prompt, Rendered(text=text, entities=load_entities(entities)))
    return prompt


@on_input("label")
async def on_label(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    key = str(payload["label"])
    text = (message.text or "").rstrip()
    if key not in LABELS or not text or len(text) > 64:
        raise Notice("Подпись должна быть от 1 до 64 символов.")
    await ctx.uow.settings.set(key, text)
    entities = custom_emoji_entities(message.entities)
    await ctx.uow.settings.set(f"{key}_entities", json.dumps(entities))
    await finish_input(ctx)
    await ctx.uow.flush()
    await show(message, await open_view(ctx, str(payload["view"])), ctx.bot)
