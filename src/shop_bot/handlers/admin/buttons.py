from typing import Any

from aiogram import Router
from aiogram.types import CallbackQuery

from shop_bot.db.models.content import Button, Screen
from shop_bot.handlers.admin.common import adm, expect, finish_input, panel
from shop_bot.handlers.admin.screen_edit import screen_or_fail
from shop_bot.handlers.context import Ctx, make_ctx
from shop_bot.handlers.ui import show
from shop_bot.keyboards.builder import LEADING_EMOJI, PLAIN, cb
from shop_bot.keyboards.callbacks import EditCb, NoopCb
from shop_bot.services import layout
from shop_bot.services.actions import STYLE_LABELS, SYS_LABELS, describe, is_slot
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import LANGS, button_label, current
from shop_bot.services.looks import LOOK_SCREENS, LOOKS, SLOT_LOOKS
from shop_bot.services.render import Rendered, Rows

ENTITY_HINT = (
    "Свой цвет отдельного товара задаётся в его карточке: «⚙️ Весь товар» → «🎨 Цвет кнопки»."
)
LAYOUT_OPS = {
    "up": lambda g, b: layout.move_row(g, b, -1),
    "down": lambda g, b: layout.move_row(g, b, 1),
    "left": lambda g, b: layout.move_in_row(g, b, -1),
    "right": lambda g, b: layout.move_in_row(g, b, 1),
    "join": layout.join_prev,
    "split": layout.split_out,
}


# Callback data uses ":" as its separator, so actions travel as "screen~main" and are
# turned back into "screen:main" when saved.
ACTION_SEP = "~"


def e(action: str, screen_id: int, button_id: int = 0, value: str = "") -> str:
    return EditCb(action=action, screen_id=screen_id, button_id=button_id, value=value).pack()


async def titles(ctx: Ctx) -> dict[str, str]:
    return {s.key: s.title for s in await ctx.uow.screens.all()}


def buttons_panel(screen: Screen) -> Rendered:
    rows: Rows = []
    for button in screen.buttons:
        mark = "🧩 " if is_slot(button.action) else ("🙈 " if not button.visible else "")
        rows.append(
            [cb(f"{mark}{button.row + 1}. {button_label(button)}", e("btn", screen.id, button.id))]
        )
    for look, label in LOOKS.items():
        if screen.key in LOOK_SCREENS.get(look, ()):
            rows.append([cb(f"⚙️ {label}", adm("looks", "item", screen.id, value=look))])
    rows.append([cb("➕ Добавить кнопку", e("add", screen.id), "success")])
    rows.append([cb("⬅️ К экрану", e("hub", screen.id))])
    text = (
        f"Кнопки экрана «{screen.title}». Цифра — номер ряда. "
        "🧩 — место, куда бот вставляет список. ⚙️ — кнопки, которые бот добавляет сам: "
        "у них меняются цвет и иконка."
    )
    return panel(text, rows)


async def card(ctx: Ctx, screen: Screen, button: Button) -> Rendered:
    sid, bid = screen.id, button.id
    lines = [
        f"Кнопка «{button_label(button)}» · язык надписи: {LANGS[current()]}",
        f"Действие: {describe(button.action, await titles(ctx))}",
        f"Цвет: {STYLE_LABELS.get(button.style or '', 'обычная')}",
        f"Иконка: {'премиум-эмодзи' if button.icon_emoji_id else 'нет'}",
        f"Ряд {button.row + 1}, место {button.pos + 1}",
    ]
    rows: Rows = [
        [cb("↑ Ряд выше", e("up", sid, bid)), cb("↓ Ряд ниже", e("down", sid, bid))],
        [cb("← Левее", e("left", sid, bid)), cb("→ Правее", e("right", sid, bid))],
        [cb("⤴️ В ряд выше", e("join", sid, bid)), cb("⤵️ Отдельным рядом", e("split", sid, bid))],
    ]
    if not is_slot(button.action):
        sample = cb(button_label(button), NoopCb().pack(), button.style, button.icon_emoji_id)
        rows = [
            [sample],
            [cb("✏️ Текст", e("btext", sid, bid)), cb("😀 Иконка", e("bicon", sid, bid))],
            [cb("🎨 Цвет", e("bcolor", sid, bid)), cb("🔗 Действие", e("baction", sid, bid))],
            *rows,
            [
                cb("🙈 Скрыть" if button.visible else "👁 Показать", e("hide", sid, bid)),
                cb("🗑 Удалить", e("del", sid, bid), "danger"),
            ],
        ]
    look = SLOT_LOOKS.get(button.action.removeprefix("slot:"))
    if is_slot(button.action) and look:
        rows.append([cb("🎨 Цвет и иконка этого списка", adm("looks", "item", sid, value=look))])
        lines.append(ENTITY_HINT)
    rows.append([cb("⬅️ К списку кнопок", e("buttons", sid))])
    return panel("\n".join(lines), rows)


def color_panel(screen_id: int, button_id: int) -> Rendered:
    rows = [
        [cb(label, e("setcolor", screen_id, button_id, key), key or PLAIN)]
        for key, label in STYLE_LABELS.items()
    ]
    rows.append([cb("⬅️ Назад", e("btn", screen_id, button_id))])
    return panel("Выберите цвет кнопки:", rows)


async def action_panel(ctx: Ctx, screen_id: int, button_id: int, kind: str) -> Rendered:
    back = [cb("⬅️ Назад", e("btn", screen_id, button_id))]
    if kind == "screen":
        rows = [
            [cb(title, e("setact", screen_id, button_id, f"screen{ACTION_SEP}{key}"))]
            for key, title in (await titles(ctx)).items()
        ]
        new = [cb("➕ Новый экран", e("newscr", screen_id, button_id), "success")]
        return panel("На какой экран ведёт кнопка?", [new, *rows, back])
    if kind == "sys":
        rows = [
            [cb(label, e("setact", screen_id, button_id, f"sys{ACTION_SEP}{key}"))]
            for key, label in SYS_LABELS.items()
        ]
        return panel("Какое действие выполняет кнопка?", [*rows, back])
    rows = [
        [cb("📄 Открыть экран", e("baction", screen_id, button_id, "screen"))],
        [cb("⚙️ Действие бота", e("baction", screen_id, button_id, "sys"))],
        [cb("🔗 Ссылка", e("burl", screen_id, button_id))],
        back,
    ]
    return panel("Что делает кнопка?", rows)


async def _button(ctx: Ctx, screen: Screen, button_id: int) -> Button:
    button = await ctx.uow.screens.button(button_id)
    if button is None or button.screen_id != screen.id:
        raise Notice("Кнопка не найдена.")
    return button


async def _relayout(ctx: Ctx, screen: Screen, button: Button, op: str) -> None:
    grid = layout.to_grid([(b.id, b.row, b.pos) for b in screen.buttons])
    new = layout.positions(LAYOUT_OPS[op](grid, button.id))
    for item in screen.buttons:
        item.row, item.pos = new[item.id]
    await ctx.uow.flush()


def _set_color(button: Button, value: str) -> None:
    button.style = value or None


def _set_action(button: Button, value: str) -> None:
    button.action = value.replace(ACTION_SEP, ":", 1)


def _toggle_visible(button: Button, _value: str) -> None:
    button.visible = not button.visible


def _drop_icon(button: Button, _value: str) -> None:
    button.icon_emoji_id = None


FIELD_SETTERS = {
    "setcolor": _set_color,
    "setact": _set_action,
    "hide": _toggle_visible,
    "noicon": _drop_icon,
}


async def _new_screen(ctx: Ctx, parent: Screen, button: Button) -> None:
    """A blank screen named after the button, with a way back to where the button lives."""
    title = LEADING_EMOJI.sub("", button.text).strip() or "Новый экран"
    taken = set(await titles(ctx))
    key = next(f"custom{n}" for n in range(1, 10_000) if f"custom{n}" not in taken)
    back = Button(row=0, pos=0, text="⬅️ Назад", action=f"screen:{parent.key}")
    ctx.uow.session.add(Screen(key=key, title=title[:128], text=title, entities=[], buttons=[back]))
    button.action = f"screen:{key}"
    await ctx.uow.flush()
    ctx.translate("screen", back.screen_id)
    ctx.translate("button", back.id)


async def _mutate(ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    button = await _button(ctx, screen, data.button_id)
    if data.action in LAYOUT_OPS:
        await _relayout(ctx, screen, button, data.action)
    elif data.action in FIELD_SETTERS:
        FIELD_SETTERS[data.action](button, data.value)
    elif data.action == "newscr":
        await _new_screen(ctx, screen, button)
    elif data.action == "delok" and not is_slot(button.action):
        await ctx.uow.screens.delete_button(button)
        await ctx.uow.session.refresh(screen, ["buttons"])
        return buttons_panel(screen)
    return await card(ctx, screen, button)


PROMPTS = {
    "btext": (
        "button_text",
        "Пришлите новый текст кнопки (до 64 символов). Пришлите «-», "
        "чтобы на кнопке была только иконка.",
    ),
    "bicon": ("button_icon", "Пришлите один премиум-эмодзи — он станет иконкой кнопки."),
    "burl": ("button_url", "Пришлите ссылку: https://…, t.me/… или @username бота/канала"),
}


async def _ask(query: CallbackQuery, ctx: Ctx, screen: Screen, data: EditCb) -> bool:
    if data.action not in PROMPTS:
        return False
    button = await _button(ctx, screen, data.button_id)
    back = e("btn", screen.id, button.id)
    kind, prompt = PROMPTS[data.action]
    extra = (
        [[cb("Убрать иконку", e("noicon", screen.id, button.id))]]
        if kind == "button_icon"
        else None
    )
    shown = Rendered(text=button_label(button)) if kind == "button_text" else None
    await expect(
        query,
        ctx,
        kind,
        prompt,
        back,
        extra,
        current=shown,
        screen_id=screen.id,
        button_id=button.id,
    )
    return True


async def _add(ctx: Ctx, screen: Screen, _data: EditCb) -> Rendered:
    button = await ctx.uow.screens.add_button(screen, text="Новая кнопка", action="screen:main")
    ctx.translate("button", button.id)
    return await card(ctx, screen, button)


async def _open_card(ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    return await card(ctx, screen, await _button(ctx, screen, data.button_id))


async def _list(_ctx: Ctx, screen: Screen, _data: EditCb) -> Rendered:
    return buttons_panel(screen)


async def _color(_ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    return color_panel(screen.id, data.button_id)


async def _action(ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    return await action_panel(ctx, screen.id, data.button_id, data.value)


async def _confirm_delete(_ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    sure = [
        [cb("Да, удалить", e("delok", screen.id, data.button_id), "danger")],
        [cb("Нет", e("btn", screen.id, data.button_id))],
    ]
    return panel("Удалить кнопку? Вернуть её можно, только добавив заново.", sure)


PANELS = {
    "buttons": _list,
    "add": _add,
    "btn": _open_card,
    "bcolor": _color,
    "baction": _action,
    "del": _confirm_delete,
}


async def _route(ctx: Ctx, screen: Screen, data: EditCb) -> Rendered:
    handler = PANELS.get(data.action)
    if handler is not None:
        return await handler(ctx, screen, data)
    return await _mutate(ctx, screen, data)


async def on_buttons(query: CallbackQuery, callback_data: EditCb, **data: Any) -> None:
    ctx = make_ctx(query, data)
    ctx.edit_mode = True
    await finish_input(ctx)
    try:
        screen = await screen_or_fail(ctx, callback_data.screen_id)
        if await _ask(query, ctx, screen, callback_data):
            return
        rendered = await _route(ctx, screen, callback_data)
    except Notice as notice:
        await query.answer(str(notice), show_alert=True)
        return
    await show(query, rendered, ctx.bot)


def register(router: Router) -> None:
    router.callback_query.register(on_buttons, EditCb.filter())
