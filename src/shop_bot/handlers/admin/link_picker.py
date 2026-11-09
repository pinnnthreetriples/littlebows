"""The screen where the admin picks the buttons under a broadcast: ready ones to tap, an own link,
«Готово». The one-off and the repeating broadcast share it; each gives its own callbacks."""

from collections.abc import Callable

from shop_bot.handlers.admin.common import panel
from shop_bot.keyboards.builder import cb
from shop_bot.services import link_buttons
from shop_bot.services.broadcast import parse_link_buttons
from shop_bot.services.errors import Notice
from shop_bot.services.link_buttons import Stored
from shop_bot.services.render import Rendered, Rows

PICK_HINT = "Выберите кнопки, которые будут под сообщением. Нажмите ещё раз, чтобы убрать."
OWN_ABOUT = "✏️ Своя ссылка — кнопка с вашим текстом: открывает любой сайт."
OWN_PROMPT = (
    "Пришлите кнопку одним сообщением:\n"
    "Текст кнопки | https://ссылка\n\n"
    "Например:\nСкидка 20% | https://example.com/sale\n\n"
    "Несколько кнопок — каждая с новой строки."
)


def picker(
    buttons: list[Stored],
    webapp_url: str,
    pick: Callable[[str], str],
    own: str,
    done: str,
) -> Rendered:
    """`pick(key)` is the callback of a button, `own` asks for a link, `done` leaves the screen."""
    chosen = {b.get("preset") for b in buttons}
    options = link_buttons.available(webapp_url)
    about = [f"{p.label} — {p.about}" for p in options] + [OWN_ABOUT]
    text = f"🔗 Кнопки под сообщением\n\n{PICK_HINT}\n\n" + "\n".join(about)
    text += f"\n\n{link_buttons.describe(buttons)}"
    rows: Rows = [
        [cb(("✅ " if p.key in chosen else "") + p.label, pick(p.key), "primary")] for p in options
    ]
    for index, button in enumerate(link_buttons.customs(buttons)):
        rows.append(
            [cb(f"✅ 🔗 {button['text']}", pick(f"{link_buttons.CUSTOM}{index}"), "primary")]
        )
    rows.append([cb("✏️ Своя ссылка", own, "primary")])
    rows.append([cb("Готово", done, "success")])
    return panel(text, rows)


def parse_own(text: str) -> Rows:
    """The links the admin typed, one per line; a line that is not «Текст | ссылка» is refused."""
    try:
        rows = parse_link_buttons(text.strip())
    except ValueError as error:
        raise Notice(f"Не понял строку «{error}». Формат: Текст | https://ссылка") from error
    if not rows:
        raise Notice("Пришлите текст кнопки и ссылку: Текст | https://ссылка")
    return rows
