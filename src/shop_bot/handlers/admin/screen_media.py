"""The «🖼 Медиа» panel of the screen editor: a photo, a GIF or a video above the text, with a
spoiler and the text above or below it. The file goes to a preview first, as a new text does."""

from typing import Any

from aiogram import F, Router
from aiogram.types import CallbackQuery, Message

from shop_bot.db.models.content import Screen
from shop_bot.handlers.admin.common import expect, finish_input, on_input
from shop_bot.handlers.admin.screen_pending import pending_from, preview, screen_or_fail
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import EditCb
from shop_bot.services.entities import utf16_len
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, screen_body
from shop_bot.services.limits import CAPTION_LIMIT, text_problem
from shop_bot.services.live_screen import hint
from shop_bot.services.media_upload import MAX_BYTES, media_from_message
from shop_bot.services.render import Rows

KIND_NAMES = {"photo": "фото", "animation": "GIF", "video": "видео"}
TOGGLES = {"mspoiler", "mabove"}


def media_label(screen: Screen) -> str:
    return KIND_NAMES.get(screen.media_kind, "фото") if screen.photo_file_id else "нет"


def long_captions(screen: Screen) -> list[str]:
    """The languages whose text would be cut under a media: Telegram allows 1024 there."""
    translated = {c: (v or {}).get("text") or "" for c, v in (screen.texts or {}).items()}
    texts = {"ru": screen.text} | translated
    sizes = {code: utf16_len(text) for code, text in texts.items()}
    return [f"{LANGS.get(c, c)} ({n})" for c, n in sizes.items() if n > CAPTION_LIMIT]


def _status(screen: Screen) -> str:
    size = utf16_len(screen_body(screen)[0])
    caption = f"Подпись: {size} из {CAPTION_LIMIT}."
    if not screen.photo_file_id:
        return f"Медиа: нет. {caption}"
    extras = ", спойлер" if screen.media_spoiler else ""
    place = "над" if screen.media_caption_above else "под"
    return f"Медиа: {media_label(screen)}{extras}. {caption} Текст {place} медиа."


def _warning(screen: Screen) -> list[str]:
    long = long_captions(screen)
    return ["⚠️ Под медиа Telegram обрежет текст на: " + ", ".join(long) + "."] if long else []


def _prompt(screen: Screen) -> str:
    limit = MAX_BYTES // 1024 // 1024
    lines = [
        f"Экран «{screen.title}». Пришлите фото, GIF или видео (до {limit} МБ) одним сообщением.",
        "GIF и видео можно прислать и файлом: .gif, .mp4, .webm, .mov.",
        "",
        _status(screen),
    ]
    lines.extend(_warning(screen))
    return "\n".join(lines)


def _controls(screen: Screen) -> Rows:
    if not screen.photo_file_id:
        return []
    sid = screen.id
    spoiler = "вкл" if screen.media_spoiler else "выкл"
    rows = [
        [cb("🗑 Убрать медиа", EditCb(action="nophoto", screen_id=sid).pack(), "danger")],
        [cb(f"🙈 Спойлер: {spoiler}", EditCb(action="mspoiler", screen_id=sid).pack())],
    ]
    if screen_body(screen)[0].strip():
        label = "⬇️ Текст под медиа" if screen.media_caption_above else "⬆️ Текст над медиа"
        rows.append([cb(label, EditCb(action="mabove", screen_id=sid).pack())])
    return rows


async def ask_media(query: CallbackQuery, ctx: Ctx, screen: Screen, back: str) -> None:
    await expect(
        query, ctx, "screen_photo", _prompt(screen), back, _controls(screen), screen_id=screen.id
    )


@on_input("screen_photo")
async def on_screen_media(message: Message, ctx: Ctx, payload: dict[str, Any]) -> None:
    screen = await screen_or_fail(ctx, int(payload["screen_id"]))
    media = await media_from_message(ctx.bot, ctx.user_id, message)
    problem = text_problem(screen_body(screen)[0], with_photo=True)
    if problem:
        raise Notice("С медиа текст экрана не поместится. " + problem)
    pending = pending_from(screen) | {"photo": media.file_id, "kind": media.kind}
    await finish_input(ctx)
    await ctx.put(pending=pending)
    await show(message, await preview(ctx, screen, pending), ctx.bot)
    for warning in _warning(screen):
        await hint(ctx.bot, ctx.user_id, warning)


async def _flip(ctx: Ctx, data: EditCb) -> Screen:
    screen = await screen_or_fail(ctx, data.screen_id)
    if not screen.photo_file_id:
        raise Notice("Сначала пришлите медиа.")
    if data.action == "mspoiler":
        screen.media_spoiler = not screen.media_spoiler
    else:
        screen.media_caption_above = not screen.media_caption_above
    return screen


async def on_toggle(query: CallbackQuery, callback_data: EditCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    ctx.edit_mode = True
    await finish_input(ctx)
    try:
        screen = await _flip(ctx, callback_data)
    except Notice as notice:
        await query.answer(str(notice), show_alert=True)
        return
    await ask_media(query, ctx, screen, EditCb(action="cancel", screen_id=screen.id).pack())


def register(router: Router) -> None:
    router.callback_query.register(on_toggle, EditCb.filter(F.action.in_(TOGGLES)))
