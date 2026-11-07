from typing import Any

from aiogram import F, Router
from aiogram.types import CallbackQuery, Message

from shop_bot.db.models.content import Screen
from shop_bot.handlers.admin.common import expect, finish_input, on_input, panel
from shop_bot.handlers.context import Ctx, make_ctx, open_view
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.entities import dump_entities, load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, current, screen_body, set_screen_body
from shop_bot.services.limits import text_problem, uses_caption
from shop_bot.services.notices.rules import SCREEN_PREFIX
from shop_bot.services.render import Rendered
from shop_bot.services.screens import compose


async def screen_or_fail(ctx: Ctx, screen_id: int) -> Screen:
    screen = await ctx.uow.screens.by_id(screen_id)
    if screen is None:
        raise Notice("Экран не найден.")
    return screen


async def live_view(ctx: Ctx, screen: Screen) -> Rendered:
    try:
        return await open_view(ctx, screen.key)
    except Notice:
        return await compose(ctx.uow, screen.key, admin=True)


async def _preview(ctx: Ctx, screen: Screen, pending: dict[str, Any]) -> Rendered:
    body = (pending["text"], load_entities(pending["entities"]))
    rendered = await compose(ctx.uow, screen.key, body=body, photo=pending["photo"] or None)
    if not pending["photo"]:
        rendered.photo = None
    controls = [
        cb("✅ Сохранить", EditCb(action="save", screen_id=screen.id).pack(), "success"),
        cb("✖️ Отмена", EditCb(action="cancel", screen_id=screen.id).pack(), "danger"),
    ]
    rendered.text = "Предпросмотр. Так экран увидит клиент:\n\n" + rendered.text
    shift = len("Предпросмотр. Так экран увидит клиент:\n\n".encode("utf-16-le")) // 2
    rendered.entities = [
        e.model_copy(update={"offset": e.offset + shift}) for e in rendered.entities
    ]
    rendered.rows.append(controls)
    return rendered


def _pending_from(screen: Screen) -> dict[str, Any]:
    text, entities = screen_body(screen)
    return {
        "screen_id": screen.id,
        "text": text,
        "entities": entities,
        "photo": screen.photo_file_id or "",
    }


@on_input("screen_text")
async def on_screen_text(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen = await screen_or_fail(ctx, int(payload["screen_id"]))
    text = message.text or message.caption or ""
    entities = message.entities or message.caption_entities
    if text.strip() in {"-", "—"}:
        text, entities = "", None
    problem = text_problem(text, with_photo=uses_caption(screen.key, screen.photo_file_id))
    if problem:
        raise Notice(problem)
    pending = _pending_from(screen) | {"text": text, "entities": dump_entities(entities)}
    await finish_input(ctx)
    await ctx.put(pending=pending)
    await show(message, await _preview(ctx, screen, pending), ctx.bot)


@on_input("screen_photo")
async def on_screen_photo(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen = await screen_or_fail(ctx, int(payload["screen_id"]))
    if not message.photo:
        raise Notice("Пришлите картинку как фото, не файлом.")
    problem = text_problem(screen_body(screen)[0], with_photo=True)
    if problem:
        raise Notice("С картинкой текст экрана не поместится. " + problem)
    pending = _pending_from(screen) | {"photo": message.photo[-1].file_id}
    await finish_input(ctx)
    await ctx.put(pending=pending)
    await show(message, await _preview(ctx, screen, pending), ctx.bot)


async def _apply(ctx: Ctx, screen: Screen, pending: dict[str, Any]) -> bool:
    """Saves the pending text and picture; True when the new text's translations are on the way."""
    before = screen_body(screen)
    await ctx.uow.screens.snapshot(screen, current(), *before)
    set_screen_body(screen, pending["text"], pending["entities"])
    screen.photo_file_id = pending["photo"] or None
    return before != screen_body(screen) and ctx.translate("screen", screen.id)


def _updating(note: str, queued: bool) -> str:
    return f"{note.rstrip('.')}. Переводы обновляются…" if queued else note


async def _undo(ctx: Ctx, screen: Screen) -> str:
    version = await ctx.uow.screens.pop_version(screen, current())
    if version is None:
        return "Предыдущих версий нет."
    set_screen_body(screen, version.text, list(version.entities))
    screen.photo_file_id = version.photo_file_id
    return _updating("Вернул предыдущую версию.", ctx.translate("screen", screen.id))


async def hub_panel(ctx: Ctx, screen: Screen) -> Rendered:
    sid = screen.id
    versions = await ctx.uow.screens.versions_count(sid, current())
    text = screen_body(screen)[0]
    preview = (text[:300] + "…") if len(text) > 300 else text
    lines = [
        f"Экран «{screen.title}» · язык текста: {LANGS[current()]}",
        f"Картинка: {'есть' if screen.photo_file_id else 'нет'}, кнопок: {len(screen.buttons)}",
        "",
        preview or "(без текста)",
    ]
    rows = [[cb("👁 Открыть как клиент", EditCb(action="open", screen_id=sid).pack())]]
    rows.append(
        [
            cb("✏️ Текст", EditCb(action="text", screen_id=sid).pack()),
            cb("🖼 Картинка", EditCb(action="photo", screen_id=sid).pack()),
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
        await _ask_photo(query, ctx, screen, back)
        return
    if action == "hub":
        await show(query, await hub_panel(ctx, screen), ctx.bot)
        return
    note = await _apply_action(ctx, screen, action)
    view = await hub_panel(ctx, screen) if action == "undo" else await live_view(ctx, screen)
    await show(query, view, ctx.bot, toast=note)


async def _ask_photo(query: CallbackQuery, ctx: Ctx, screen: Screen, back: str) -> None:
    extra = []
    if screen.photo_file_id:
        remove = EditCb(action="nophoto", screen_id=screen.id).pack()
        extra.append([cb("Убрать картинку", remove, "danger")])
    prompt = f"Экран «{screen.title}». Пришлите новую картинку."
    await expect(query, ctx, "screen_photo", prompt, back, extra, screen_id=screen.id)


async def _apply_action(ctx: Ctx, screen: Screen, action: str) -> str:
    pending = await ctx.get("pending")
    await ctx.put(pending=None)
    await finish_input(ctx)
    if action == "save" and pending and pending.get("screen_id") == screen.id:
        return _updating("Сохранено", await _apply(ctx, screen, pending))
    if action == "nophoto":
        await _apply(ctx, screen, _pending_from(screen) | {"photo": ""})
        return "Картинка убрана"
    if action == "notext":
        queued = await _apply(ctx, screen, _pending_from(screen) | {"text": "", "entities": []})
        return _updating("Текст убран", queued)
    if action == "undo":
        return await _undo(ctx, screen)
    return ""


SCREEN_ACTIONS = {"text", "photo", "save", "cancel", "undo", "nophoto", "notext", "open", "hub"}


def register(router: Router) -> None:
    router.callback_query.register(on_edit, EditCb.filter(F.action.in_(SCREEN_ACTIONS)))
