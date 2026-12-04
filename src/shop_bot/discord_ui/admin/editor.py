"""«🎨 Тексты и кнопки» in Discord: the screens, their buttons and the buttons' looks.

The Telegram editor's screens are used as they are (the hub of a screen, the card of a button,
the colour and action pickers: `handlers/admin/screen_edit.py`, `buttons.py`, `looks.py`); this
module answers their `e:…` buttons and writes beside them what Discord cannot show the way
Telegram does: the lists (a numbered text and number buttons instead of a button per line) and
every typed input (a modal: editor_forms.py; a picture: photo.py)."""

from typing import Any

from shop_bot.db.models.content import Screen
from shop_bot.discord_ui.admin import photo
from shop_bot.discord_ui.admin.lists import numbers, pager
from shop_bot.discord_ui.admin.registry import asection
from shop_bot.discord_ui.admin.runtime import has_bot
from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Reply
from shop_bot.discord_ui.views.registry import DVIEWS
from shop_bot.handlers.admin.buttons import ACTION_SEP, _button, _route, e, titles
from shop_bot.handlers.admin.common import SECTIONS, AdminInput, adm, finish_input, panel
from shop_bot.handlers.admin.screen_edit import SCREEN_ACTIONS, _apply_action, hub_panel
from shop_bot.handlers.admin.screen_pending import screen_or_fail
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb, EditCb
from shop_bot.services.actions import PREMIUM_ACTIONS, SYS_LABELS, is_slot
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import LANGS, button_label, current, edit_lang_key, screen_body, using
from shop_bot.services.limits import text_problem
from shop_bot.services.looks import LOOK_SCREENS, LOOKS
from shop_bot.services.notices.rules import SCREEN_PREFIX
from shop_bot.services.pagination import paginate
from shop_bot.services.render import BLANK, Rendered, Rows
from shop_bot.services.screens import compose

SCREENS_PER_PAGE = 10
BUTTONS_PER_PAGE = 10
ACTIONS_PER_PAGE = 10
TEXT_MAX = 4000  # what a Discord modal holds
TELEGRAM_ONLY = "Это можно сделать только в Telegram."


async def screens_page(tg: TgCtx, page_no: int = 1) -> Rendered:
    """Every screen of the shop in the order a buyer meets them (the notifications' own screens
    are edited from their cards)."""
    shown = [s for s in await tg.uow.screens.all() if not s.key.startswith(SCREEN_PREFIX)]
    page = paginate(shown, page_no, SCREENS_PER_PAGE)
    offset = (page.number - 1) * SCREENS_PER_PAGE
    lines = [f"{offset + n}. {s.title or s.key}" for n, s in enumerate(page.items, start=1)]
    rows: Rows = [
        [
            cb(f"🌐 Язык правки: {LANGS[current()]}", adm("editlang"), "primary"),
            cb("🌐 Перевести всё заново", adm("translate")),
        ]
    ]
    rows += numbers(offset + 1, [e("hub", s.id) for s in page.items])
    rows += pager(page.number, page.total, lambda n: adm("screens", page=n))
    head = (
        "🎨 Тексты и кнопки. Нажмите номер экрана — в нём меняются текст, картинка и каждая "
        "кнопка.\nЭкраны идут в том порядке, как их проходит покупатель.\n"
        f"Тексты и надписи кнопок правятся на языке {LANGS[current()]}; цвета, иконки, "
        "картинки и действия — общие для всех языков."
    )
    return panel("\n\n".join([head, "\n".join(lines)]), rows)


@asection("screens")
async def screens(tg: TgCtx, data: AdmCb) -> Reply:
    return await screens_page(tg, data.page)


@asection("editlang")
async def edit_language(tg: TgCtx, data: AdmCb) -> Reply:
    if data.action == "set" and data.value in LANGS:
        await tg.uow.settings.set(edit_lang_key(tg.user_id), data.value)
        with using(data.value):
            return await screens_page(tg)
    return await SECTIONS["editlang"](tg, data)


async def _hub(tg: TgCtx, screen: Screen, note: str = "") -> Rendered:
    hub = await hub_panel(tg, screen)
    hub.text = f"{note}\n\n{hub.text}" if note else hub.text
    return hub


async def _ask_text(tg: TgCtx, screen: Screen) -> Rendered:
    text = screen_body(screen)[0]
    if len(text) > TEXT_MAX:
        raise ServiceNotice(
            f"Текст длиннее {TEXT_MAX} знаков: в Discord его не поправить, "
            "а сократить можно в Telegram."
        )
    await tg.state.set_state(AdminInput.value)
    title = f"Экран «{screen.title}»"
    pending = {"kind": "screen_text", "arg": screen.id, "default": text, "title": title}
    await tg.put(admin_input=pending)
    return panel("", [])


async def _ask_photo(tg: TgCtx, screen: Screen) -> Rendered:
    if not has_bot() or tg.config.main_admin_id is None:
        raise ServiceNotice(f"Картинка экрана хранится в Telegram. {TELEGRAM_ONLY}")
    problem = text_problem(screen_body(screen)[0], with_photo=True)
    if problem:
        raise ServiceNotice("С картинкой текст экрана не поместится. " + problem)
    photo.wait(tg.user_id, screen.id)
    rows: Rows = []
    if screen.photo_file_id:
        rows.append([cb("Убрать картинку", e("nophoto", screen.id), "danger")])
    rows.append([cb("Отмена", e("cancel", screen.id))])
    text = (
        f"Экран «{screen.title}». Пришлите новую картинку: отправьте её этому боту в личные "
        f"сообщения следующим сообщением, как изображение. Жду {photo.WAIT // 60} минут."
    )
    return panel(text, rows)


def _icon_panel(tg: TgCtx, screen: Screen, button_id: int) -> Rendered:
    """An icon is a Telegram premium emoji: it cannot be typed here, but it can be removed."""
    rows: Rows = [
        [cb("Убрать иконку", e("noicon", screen.id, button_id))],
        [cb("⬅️ Назад", e("btn", screen.id, button_id))],
    ]
    text = f"Иконка кнопки — премиум-эмодзи Telegram. {TELEGRAM_ONLY} Здесь её можно убрать."
    return panel(text, rows)


async def buttons_page(tg: TgCtx, screen: Screen, page_no: int = 1) -> Rendered:
    """The screen's buttons as a numbered text, ten to a page."""
    page = paginate(screen.buttons, page_no, BUTTONS_PER_PAGE)
    offset = (page.number - 1) * BUTTONS_PER_PAGE
    lines = []
    for n, button in enumerate(page.items, start=1):
        mark = "🧩 " if is_slot(button.action) else ("🙈 " if not button.visible else "")
        label = button_label(button).replace(BLANK, "").strip() or "(только иконка)"
        lines.append(f"{offset + n}. {mark}{label} · ряд {button.row + 1}")
    sid = screen.id
    rows = numbers(offset + 1, [e("btn", sid, b.id) for b in page.items])
    rows += pager(page.number, page.total, lambda n: e("buttons", sid, 0, str(n)))
    tail = [cb("➕ Добавить кнопку", e("add", sid), "success")]
    for look, label in LOOKS.items():
        if screen.key in LOOK_SCREENS.get(look, ()):
            tail.append(cb(f"⚙️ {label}", adm("looks", "item", sid, value=look)))
    tail.append(cb("⬅️ К экрану", e("hub", sid)))
    rows.append(tail)
    head = (
        f"Кнопки экрана «{screen.title}». Нажмите номер, чтобы открыть кнопку. "
        "🧩 — место, куда бот вставляет список. ⚙️ — кнопки, которые бот добавляет сам: "
        "у них меняются цвет и иконка."
    )
    body = "\n".join(lines) if lines else "Кнопок пока нет."
    return panel(f"{head}\n\n{body}", rows)


async def action_page(tg: TgCtx, screen: Screen, button_id: int, value: str) -> Rendered:
    """What a button opens or does: the screens or the bot's actions, ten to a page. `value` is
    «screen» or «sys», with «~<page>» after it."""
    kind, _, number = value.partition(ACTION_SEP)
    sid = screen.id
    if kind == "screen":
        choices = await titles(tg)
        title, tail = (
            "На какой экран ведёт кнопка?",
            [cb("➕ Новый экран", e("newscr", sid, button_id), "success")],
        )
    else:
        choices = {k: v for k, v in SYS_LABELS.items() if k not in PREMIUM_ACTIONS}
        title, tail = "Какое действие выполняет кнопка?", []
    page = paginate(list(choices.items()), int(number) if number.isdigit() else 1, ACTIONS_PER_PAGE)
    offset = (page.number - 1) * ACTIONS_PER_PAGE
    lines = [f"{offset + n}. {label}" for n, (_, label) in enumerate(page.items, start=1)]
    picks = [e("setact", sid, button_id, f"{kind}{ACTION_SEP}{key}") for key, _ in page.items]
    rows = numbers(offset + 1, picks)
    rows += pager(
        page.number, page.total, lambda n: e("baction", sid, button_id, f"{kind}{ACTION_SEP}{n}")
    )
    rows.append([*tail, cb("⬅️ Назад", e("btn", sid, button_id))])
    return panel(title + "\n\n" + "\n".join(lines), rows)


async def _button_ask(tg: TgCtx, screen: Screen, data: EditCb) -> Rendered:
    button = await _button(tg, screen, data.button_id)
    pending: dict[str, Any] = {"kind": "button_url", "arg": button.id}
    if data.action == "btext":
        label = button_label(button).replace(BLANK, "").strip()
        pending = {"kind": "button_text", "arg": button.id, "default": label}
    await tg.state.set_state(AdminInput.value)
    await tg.put(admin_input=pending)
    return panel("", [])


async def edit(tg: TgCtx, data: EditCb) -> Reply:
    """The answer to a button of the screen editor (`e:<action>:<screen>:<button>:<value>`)."""
    tg.edit_mode = True
    await finish_input(tg)
    photo.cancel(tg.user_id)
    screen = await screen_or_fail(tg, data.screen_id)
    action = data.action
    if action == "hub":
        return await _hub(tg, screen)
    if action == "text":
        return await _ask_text(tg, screen)
    if action == "photo":
        return await _ask_photo(tg, screen)
    if action in SCREEN_ACTIONS:  # save, cancel, undo, nophoto, notext
        return await _hub(tg, screen, await _apply_action(tg, screen, action))
    if action == "buttons":
        return await buttons_page(tg, screen, int(data.value) if data.value.isdigit() else 1)
    if action in ("btext", "burl"):
        return await _button_ask(tg, screen, data)
    if action == "baction" and data.value.partition(ACTION_SEP)[0] in ("screen", "sys"):
        return await action_page(tg, screen, data.button_id, data.value)
    if action == "bicon":
        return _icon_panel(tg, screen, data.button_id)
    return await _route(tg, screen, data)


async def as_client(ctx: Ctx, tg: TgCtx, data: EditCb) -> Reply:
    """«👁 Открыть как клиент»: the screen as a buyer sees it, with a way back to the editor
    on top (the buyer's own buttons would take the admin away from it)."""
    screen = await screen_or_fail(tg, data.screen_id)
    handler = DVIEWS.get(screen.key)
    shown = await handler(ctx) if handler else await compose(tg.uow, screen.key)
    if isinstance(shown, Rendered):
        shown.rows.insert(0, [cb("⬅️ К правке экрана", e("hub", screen.id))])
    return shown


@asection("looks")
async def looks(tg: TgCtx, data: AdmCb) -> Reply:
    """The look of the buttons the bot adds itself. Their icon is a Telegram premium emoji."""
    if data.action == "icon" and data.value.partition(".")[0] in LOOKS:
        key = data.value.partition(".")[0]
        rows: Rows = [
            [cb("Убрать иконку", adm("looks", "noicon", data.item_id, value=key))],
            [cb("⬅️ Назад", adm("looks", "item", data.item_id, value=key))],
        ]
        text = f"Иконка — премиум-эмодзи Telegram. {TELEGRAM_ONLY} Здесь её можно убрать."
        return panel(text, rows)
    screen = await SECTIONS["looks"](tg, data)
    screen.text = screen.text.replace(" Первая строка — образец.", "")
    return screen
