from typing import Any

from aiogram import F, Router
from aiogram.types import CallbackQuery, Message

from shop_bot.db.models.content import Screen
from shop_bot.handlers.admin.common import expect, finish_input, on_input, panel
from shop_bot.handlers.admin.screen_media import ask_media, media_label
from shop_bot.handlers.admin.screen_pending import (
    apply,
    live_view,
    pending_from,
    preview,
    screen_or_fail,
    undo,
    updating,
)
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import refuse, show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.entities import dump_entities, load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, current, screen_body
from shop_bot.services.limits import text_problem
from shop_bot.services.notices.rules import SCREEN_PREFIX
from shop_bot.services.render import Rendered


@on_input("screen_text")
async def on_screen_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen = await screen_or_fail(ctx, int(payload["screen_id"]))
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities
    if text.strip() in {"-", "—"}:
        text, entities = "", None
    problem = text_problem(text, with_photo=bool(screen.photo_file_id))
    if problem:
        raise Notice(problem)
    pending = pending_from(screen) | {"text": text, "entities": dump_entities(entities)}
    await finish_input(ctx)
    await ctx.put(pending=pending)
    await show(message, await preview(ctx, screen, pending), ctx)


async def hub_panel(ctx: Ctx, screen: Screen) -> Rendered:
    sid = screen.id
    versions = await ctx.uow.screens.versions_count(sid, current())
    text = screen_body(screen)[0]
    shown = (text[:300] + "…") if len(text) > 300 else text
    lines = [
        f"Экран «{screen.title}» · язык текста: {LANGS[current()]}",
        f"Медиа: {media_label(screen)}, кнопок: {len(screen.buttons)}",
        "",
        shown or "(без текста)",
    ]
    rows = [[cb("👁 Открыть как клиент", EditCb(action="open", screen_id=sid).pack())]]
    rows.append(
        [
            cb("✏️ Текст", EditCb(action="text", screen_id=sid).pack()),
            cb("🖼 Медиа", EditCb(action="photo", screen_id=sid).pack()),
        ]
    )
    rows.append([cb("🔘 Кнопки экрана", EditCb(action="buttons", screen_id=sid).pack(), "primary")])
    if versions:
        rows.append(
            [
                cb(
                    f"↩️ Вернуть прошлую версию ({versions})",
                    EditCb(action="undo", screen_id=sid).pack(),
                )
            ]
        )
    if screen.key.startswith(SCREEN_PREFIX):
        rows.append([cb("⬅️ К уведомлениям", AdmCb(section="notices").pack())])
    else:
        rows.append([cb("⬅️ К экранам", AdmCb(section="screens").pack())])
    return panel("\n".join(lines), rows)


async def on_edit(query: CallbackQuery, callback_data: EditCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    ctx.edit_mode = True
    await finish_input(ctx)
    try:
        await _edit(query, ctx, callback_data)
    except Notice as notice:  # e.g. a button of a screen that was deleted
        await refuse(query, ctx, notice)


async def _edit(query: CallbackQuery, ctx: Ctx, callback_data: EditCb) -> None:
    action = callback_data.action
    screen = await screen_or_fail(ctx, callback_data.screen_id)
    back = EditCb(action="cancel", screen_id=screen.id).pack()
    if action == "text":
        prompt = (
            f"Экран «{screen.title}», язык {LANGS[current()]}. Пришлите новый текст одним сообщением. "
            "Жирный, курсив, ссылки и премиум-эмодзи сохранятся.\n"
            "Чтобы экран был без текста, нажмите «Убрать текст» или пришлите «-»."
        )
        clear = [
            [cb("🧹 Убрать текст", EditCb(action="notext", screen_id=screen.id).pack(), "danger")]
        ]
        text, entities = screen_body(screen)
        shown = Rendered(text=text, entities=load_entities(entities))
        await expect(
            query, ctx, "screen_text", prompt, back, clear, current=shown, screen_id=screen.id
        )
        return
    if action == "photo":
        await ask_media(query, ctx, screen, back)
        return
    if action == "hub":
        await show(query, await hub_panel(ctx, screen), ctx)
        return
    note = await _apply_action(ctx, screen, action)
    view = await hub_panel(ctx, screen) if action == "undo" else await live_view(ctx, screen)
    await show(query, view, ctx, toast=note)


async def _apply_action(ctx: Ctx, screen: Screen, action: str) -> str:
    pending = await ctx.get("pending")
    await ctx.put(pending=None)
    await finish_input(ctx)
    if action == "save" and pending and pending.get("screen_id") == screen.id:
        return updating("Сохранено", await apply(ctx, screen, pending))
    if action == "nophoto":
        await apply(ctx, screen, pending_from(screen) | {"photo": ""})
        return "Медиа убрано"
    if action == "notext":
        queued = await apply(ctx, screen, pending_from(screen) | {"text": "", "entities": []})
        return updating("Текст убран", queued)
    if action == "undo":
        return await undo(ctx, screen)
    return ""


SCREEN_ACTIONS = {"text", "photo", "save", "cancel", "undo", "nophoto", "notext", "open", "hub"}


def register(router: Router) -> None:
    router.callback_query.register(on_edit, EditCb.filter(F.action.in_(SCREEN_ACTIONS)))
