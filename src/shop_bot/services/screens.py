from dataclasses import replace
from typing import Any

from aiogram.types import MessageEntity

from shop_bot.db.models.content import MediaSlot
from shop_bot.keyboards.builder import admin_colored
from shop_bot.keyboards.callbacks import EditCb
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import append_plain, load_entities, utf16_len
from shop_bot.services.i18n import screen_body
from shop_bot.services.limits import fit_caption
from shop_bot.services.looks import apply_looks
from shop_bot.services.render import EMPTY_TEXT, BtnSpec, Media, Rendered, Rows, build_rows
from shop_bot.services.rich import Parts


def admin_row(screen_id: int) -> list[BtnSpec]:
    return [
        BtnSpec("✏️ Текст", EditCb(action="text", screen_id=screen_id).pack()),
        BtnSpec("🖼 Медиа", EditCb(action="photo", screen_id=screen_id).pack()),
        BtnSpec("🔘 Кнопки", EditCb(action="buttons", screen_id=screen_id).pack()),
        BtnSpec("⚙️ Ещё", EditCb(action="hub", screen_id=screen_id).pack()),
    ]


def screen_media(slot: MediaSlot) -> Media | None:
    """The media the owner put on a screen (or kept in one of its versions); None for none."""
    if not slot.photo_file_id:
        return None
    return Media(slot.photo_file_id, slot.media_kind, slot.media_spoiler, slot.media_caption_above)


def set_screen_media(slot: MediaSlot, media: Media | None) -> None:
    slot.photo_file_id = media.file_id if media else None
    slot.media_kind = media.kind if media else "photo"
    slot.media_spoiler = media.spoiler if media else False
    slot.media_caption_above = media.caption_above if media else False


async def compose(
    uow: Uow,
    key: str,
    *,
    arg: int = 0,
    slots: dict[str, Rows] | None = None,
    tail: str = "",
    tail_entities: list[MessageEntity] | None = None,
    head: str = "",
    head_entities: list[MessageEntity] | None = None,
    body: tuple[str, list[MessageEntity]] | None = None,
    media: Media | None = None,
    no_media: bool = False,
    admin: bool = False,
    hide: frozenset[str] = frozenset(),
    admin_rows: Rows | None = None,
) -> Rendered:
    screen = await uow.screens.get(key)
    if screen is None:
        return Rendered(text=tail or key)
    if body is None:
        own_text, raw = screen_body(screen)
        body = (own_text, load_entities(raw))
    text, entities = body
    parts = Parts(
        (head, list(head_entities or [])), (text, entities), (tail, list(tail_entities or []))
    )
    shift = utf16_len(f"{text}\n\n") if text and tail else 0
    text, entities = append_plain(text, entities, tail)
    entities = entities + [
        e.model_copy(update={"offset": e.offset + shift}) for e in tail_entities or []
    ]
    if head:  # dynamic text above the body, joined as is: it ends with its own line break
        head = head if text else head.rstrip()
        lead = utf16_len(head)
        moved = [e.model_copy(update={"offset": e.offset + lead}) for e in entities]
        text, entities = head + text, [*(head_entities or []), *moved]
    final_media = None if no_media else media or screen_media(screen)
    buttons = [b for b in screen.buttons if b.action not in hide]
    rows = build_rows(buttons, arg, slots or {})
    if admin:
        rows.extend(admin_colored(admin_rows if admin_rows is not None else [admin_row(screen.id)]))
    fitted = fit_caption(text or ("" if final_media else EMPTY_TEXT), final_media is not None)
    size = utf16_len(fitted)
    kept = [e for e in entities if e.offset + e.length <= size] if text else []
    rendered = Rendered(text=fitted, entities=kept, media=final_media, rows=rows, rich=parts)
    return await apply_looks(uow, rendered)


def rebind(rows: Rows, pressed: str, /, **changes: Any) -> Rows:
    """Gives the button whose callback is `pressed` what only the bot knows: a link, a payload."""
    return [[replace(s, **changes) if s.callback == pressed else s for s in row] for row in rows]
