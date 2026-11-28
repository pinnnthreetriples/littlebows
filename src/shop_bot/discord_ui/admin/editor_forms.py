"""The modals of the screen editor: the text of a screen, the label and link of a button, the
label of a look. Each is what the Telegram editor does with a typed message
(`handlers/admin/screen_edit.py`, `button_inputs.py`, `looks.py`), with the text from the form."""

from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import LOOK_SLOTS, form
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.buttons import card
from shop_bot.handlers.admin.looks import item_panel
from shop_bot.handlers.admin.screen_edit import _pending_from, _preview, screen_or_fail
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.services.actions import normalize_url, valid_url
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import screen_body, set_button_label
from shop_bot.services.limits import button_problem, text_problem
from shop_bot.services.looks import LOOKS, text_key
from shop_bot.services.render import BLANK

EMPTY = {"-", "—"}


@form("screen_text")
async def on_screen_text(tg: TgCtx, arg: int, text: str) -> Reply:
    """The new text goes to a preview first, as in Telegram; «Сохранить» there stores it. The
    formatting of the old text stays only when the text itself was not touched."""
    screen = await screen_or_fail(tg, arg)
    old, entities = screen_body(screen)
    if text in EMPTY:
        text, entities = "", []
    elif text != old.strip():
        entities = []
    problem = text_problem(text, with_photo=bool(screen.photo_file_id))
    if problem:
        raise ServiceNotice(problem)
    pending = _pending_from(screen) | {"text": text, "entities": entities}
    await tg.put(pending=pending)
    return finalize(await _preview(tg, screen, pending))


async def _target(tg: TgCtx, button_id: int):
    button = await tg.uow.screens.button(button_id)
    if button is None:
        raise ServiceNotice("Кнопка не найдена.")
    return await screen_or_fail(tg, button.screen_id), button


@form("button_text")
async def on_button_text(tg: TgCtx, arg: int, text: str) -> Reply:
    screen, button = await _target(tg, arg)
    if text in EMPTY:
        text = BLANK
    problem = button_problem(text)
    if problem:
        raise ServiceNotice(problem)
    set_button_label(button, text)
    tg.translate("button", button.id)
    await tg.uow.flush()
    return finalize(await card(tg, screen, button))


@form("button_url")
async def on_button_url(tg: TgCtx, arg: int, text: str) -> Reply:
    screen, button = await _target(tg, arg)
    url = normalize_url(text)
    if not valid_url(url):
        raise ServiceNotice(
            "Нужна ссылка https://…, t.me/… или @username бота/канала, без пробелов."
        )
    button.action = f"url:{url}"
    await tg.uow.flush()
    return finalize(await card(tg, screen, button))


@form("look_text")
async def on_look_text(tg: TgCtx, arg: int, text: str) -> Reply:
    screen_id, place = divmod(arg, LOOK_SLOTS)
    key = list(LOOKS)[place]
    if text in EMPTY:
        text = ""
    else:
        problem = button_problem(text)
        if problem:
            raise ServiceNotice(problem)
    await tg.uow.settings.set(text_key(key), text)
    return finalize(await item_panel(tg, key, screen_id))
