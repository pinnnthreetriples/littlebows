from dataclasses import replace
from typing import Any

from aiogram.types import MessageEntity

from shop_bot.keyboards.builder import admin_colored
from shop_bot.keyboards.callbacks import EditCb
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import append_plain, load_entities, utf16_len
from shop_bot.services.i18n import screen_body
from shop_bot.services.limits import fit_caption, uses_caption
from shop_bot.services.looks import apply_looks
from shop_bot.services.render import EMPTY_TEXT, BtnSpec, Rendered, Rows, build_rows


def admin_row(screen_id: int) -> list[BtnSpec]:
    return [
        BtnSpec("✏️ Текст", EditCb(action="text", screen_id=screen_id).pack()),
        BtnSpec("🖼 Фото", EditCb(action="photo", screen_id=screen_id).pack()),
        BtnSpec("🔘 Кнопки", EditCb(action="buttons", screen_id=screen_id).pack()),
        BtnSpec("⚙️ Ещё", EditCb(action="hub", screen_id=screen_id).pack()),
    ]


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
    photo: str | None = None,
    admin: bool = False,
    hide: frozenset[str] = frozenset(),
    own_photo: bool = False,
    admin_rows: Rows | None = None,
) -> Rendered:
    screen = await uow.screens.get(key)
    if screen is None:
        return Rendered(text=tail or key)
    if body is None:
        own_text, raw = screen_body(screen)
        body = (own_text, load_entities(raw))
    text, entities = body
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
    final_photo = photo if own_photo else photo or screen.photo_file_id
    buttons = [b for b in screen.buttons if b.action not in hide]
    rows = build_rows(buttons, arg, slots or {})
    if admin:
        rows.extend(admin_colored(admin_rows if admin_rows is not None else [admin_row(screen.id)]))
    fitted = fit_caption(
        text or ("" if final_photo else EMPTY_TEXT), uses_caption(key, final_photo)
    )
    size = utf16_len(fitted)
    kept = [e for e in entities if e.offset + e.length <= size] if text else []
    rendered = Rendered(text=fitted, entities=kept, photo=final_photo, rows=rows)
    return await apply_looks(uow, rendered)


def rebind(rows: Rows, pressed: str, /, **changes: Any) -> Rows:
    """Gives the button whose callback is `pressed` what only the bot knows: a link, a payload."""
    return [[replace(s, **changes) if s.callback == pressed else s for s in row] for row in rows]
