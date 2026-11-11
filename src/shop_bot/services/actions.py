SYS_LABELS: dict[str, str] = {
    "pay_stars": "Оплата звёздами (только на экране оплаты)",
    "pay_crypto": "Оплата через CryptoBot (только на экране оплаты)",
    "pay_free": "Получить бесплатно (только на экране оплаты, при скидке 100%)",
    "promo_enter": "Ввести промокод (только на экране оплаты)",
    "promo_clear": "Убрать промокод (только на экране оплаты)",
    "pay_go": "Перейти к оплате (ссылка счёта; только на экране счёта)",
    "pay_check": "Проверить оплату (только на экране счёта)",
    "pay_methods": "Другой способ оплаты (только на экране счёта)",
    "pay_back": "Назад из оплаты (только на экране оплаты)",
    "language": "Выбор языка",
    "games": "Игры (открыть мини-приложение)",
    "tries": "Купить попытки в играх",
    "tries_buy": "Купить пакет попыток (только на экране попыток)",
    "luck_remind_off": "Не напоминать о бесплатной попытке (только в напоминании)",
    "luck_remind_on": "Напоминать о бесплатной попытке (только в напоминании)",
    "videos": "Купить видео",
    "widget_classic": "Обычный экран (только под карточкой покупки видео)",
    "widget_menu": "В меню (только под карточкой покупки видео)",
    "video_custom": "Видео: своё количество",
    "full_access": "Полный доступ",
    "archive": "Мой архив",
    "support": "Поддержка (переписка)",
    "support_write": "Поддержка: задать вопрос",
    "support_confirm": "Поддержка: подтвердить переход к вводу",
    "support_stay": "Поддержка: остаться в текущем вводе",
    "support_history": "Поддержка: история",
    "support_older": "Поддержка: предыдущие сообщения",
    "support_entry": "Поддержка: сообщение",
    "support_text": "Поддержка: полный текст сообщения",
    "support_file": "Поддержка: вложение",
}

SLOT_LABELS: dict[str, str] = {
    "play": "кнопка «Играть» (открывает игры)",
    "tries_packs": "пакеты попыток (1, 5, 10) с ценами",
    "video_options": "кнопки количества видео",
    "tariffs": "кнопки тарифов",
    "archive_pages": "листание архива",
    "langs": "кнопки языков",
    "support_entries": "сообщения поддержки",
    "support_pages": "листание истории поддержки",
    "support_content": "текст и вложения сообщения поддержки",
}

STYLE_LABELS: dict[str, str] = {
    "": "обычная",
    "primary": "синяя",
    "success": "зелёная",
    "danger": "красная",
}


DESCRIBERS = {
    "url": lambda value, _titles: f"ссылка {value}",
    "screen": lambda value, titles: f"экран «{titles.get(value, value)}»",
    "sys": lambda value, _titles: f"действие «{SYS_LABELS.get(value, value)}»",
    "slot": lambda value, _titles: f"блок: {SLOT_LABELS.get(value, value)}",
}


def describe(action: str, screen_titles: dict[str, str]) -> str:
    kind, _, value = action.partition(":")
    describer = DESCRIBERS.get(kind)
    return describer(value, screen_titles) if describer else action


def is_slot(action: str) -> bool:
    return action.startswith("slot:")


def normalize_url(raw: str) -> str:
    """«@name» and «t.me/name» become https://t.me/name; anything else is returned stripped."""
    url = raw.strip()
    if url.startswith("@") and len(url) > 1:
        url = "t.me/" + url[1:]
    return "https://" + url if url.startswith(("t.me/", "telegram.me/")) else url


def valid_url(url: str) -> bool:
    return url.startswith(("https://", "http://", "tg://")) and " " not in url and len(url) < 500
