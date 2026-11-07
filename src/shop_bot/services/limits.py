from shop_bot.services.entities import utf16_len

CAPTION_LIMIT = 1024
TEXT_LIMIT = 4096
BUTTON_TEXT_LIMIT = 64


def uses_caption(key: str, photo: str | None) -> bool:
    # CAPTCHA has a generated photo rather than a stored Telegram file ID.
    return bool(photo) or key == "captcha"


def text_problem(text: str, with_photo: bool) -> str | None:
    limit = CAPTION_LIMIT if with_photo else TEXT_LIMIT
    size = utf16_len(text)
    if size <= limit:
        return None
    where = "под картинкой" if with_photo else "в сообщении"
    return (
        f"Текст {where} длиной {size} символов, а Telegram разрешает {limit}. "
        f"Сократите на {size - limit}."
    )


def button_problem(text: str) -> str | None:
    if not text.strip():
        return "Текст кнопки не может быть пустым."
    if len(text) > BUTTON_TEXT_LIMIT:
        return f"Текст кнопки длиннее {BUTTON_TEXT_LIMIT} символов. Сократите его."
    return None


def fit_caption(text: str, with_photo: bool) -> str:
    limit = CAPTION_LIMIT if with_photo else TEXT_LIMIT
    if utf16_len(text) <= limit:
        return text
    while utf16_len(text) > limit - 1:
        text = text[:-1]
    return text + "…"
