"""What the screen editor keeps between a typed value and «Сохранить»: the pending text and
media, their preview, and saving or undoing them."""

from typing import Any

from shop_bot.db.models.content import Screen
from shop_bot.handlers.context import Ctx, open_view
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import EditCb
from shop_bot.services.entities import load_entities
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import current, screen_body, set_screen_body
from shop_bot.services.render import Media, Rendered
from shop_bot.services.screens import compose, screen_media, set_screen_media

PREVIEW_HEAD = "Предпросмотр. Так экран увидит клиент:\n\n"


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


def pending_media(pending: dict[str, Any]) -> Media | None:
    """The media of a pending change; one stored without a kind (an older one) is a photo."""
    if not pending.get("photo"):
        return None
    return Media(
        pending["photo"],
        pending.get("kind") or "photo",
        bool(pending.get("spoiler")),
        bool(pending.get("above")),
    )


def pending_from(screen: Screen) -> dict[str, Any]:
    text, entities = screen_body(screen)
    media = screen_media(screen)
    return {
        "screen_id": screen.id,
        "text": text,
        "entities": entities,
        "photo": media.file_id if media else "",
        "kind": media.kind if media else "photo",
        "spoiler": bool(media and media.spoiler),
        "above": bool(media and media.caption_above),
    }


async def preview(ctx: Ctx, screen: Screen, pending: dict[str, Any]) -> Rendered:
    media = pending_media(pending)
    rendered = await compose(
        ctx.uow,
        screen.key,
        body=(pending["text"], load_entities(pending["entities"])),
        media=media,
        no_media=media is None,
        head=PREVIEW_HEAD,
    )
    rendered.rows.append(
        [
            cb("✅ Сохранить", EditCb(action="save", screen_id=screen.id).pack(), "success"),
            cb("✖️ Отмена", EditCb(action="cancel", screen_id=screen.id).pack(), "danger"),
        ]
    )
    return rendered


async def apply(ctx: Ctx, screen: Screen, pending: dict[str, Any]) -> bool:
    """Saves the pending text and media; True when the new text's translations are on the way."""
    before = screen_body(screen)
    await ctx.uow.screens.snapshot(screen, current(), *before)
    set_screen_body(screen, pending["text"], pending["entities"])
    set_screen_media(screen, pending_media(pending))
    return before != screen_body(screen) and ctx.translate("screen", screen.id)


def updating(note: str, queued: bool) -> str:
    return f"{note.rstrip('.')}. Переводы обновляются…" if queued else note


async def undo(ctx: Ctx, screen: Screen) -> str:
    version = await ctx.uow.screens.pop_version(screen, current())
    if version is None:
        return "Предыдущих версий нет."
    set_screen_body(screen, version.text, list(version.entities))
    set_screen_media(screen, screen_media(version))
    return updating("Вернул предыдущую версию.", ctx.translate("screen", screen.id))
