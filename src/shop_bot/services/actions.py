SYS_LABELS: dict[str, str] = {
    "pay_stars": "Оплата звёздами (только на экране оплаты)",
    "pay_crypto": "Оплата через CryptoBot (только на экране оплаты)",
    "pay_heleket": "Оплата криптой, Heleket (Discord; только на экране оплаты)",
    "pay_free": "Получить бесплатно (только на экране оплаты, при скидке 100%)",
    "promo_enter": "Ввести промокод (только на экране оплаты)",
    "promo_clear": "Убрать промокод (только на экране оплаты)",
    "pay_go": "Перейти к оплате (ссылка счёта; только на экране счёта)",
    "pay_check": "Проверить оплату (только на экране счёта)",
    "pay_methods": "Другой способ оплаты (только на экране счёта)",
    "pay_back": "Назад из оплаты (только на экране оплаты)",
    "language": "Выбор языка",
    "welcome_play": "Приветствие: открыть мини-приложение с играми",
    "games": "Игры (открыть мини-приложение)",
    "wheel": "Колесо удачи (Discord: одна попытка; в Telegram скрыта)",
    "tries": "Купить попытки в играх",
    "tries_buy": "Купить пакет попыток (только на экране попыток)",
    "stars_topup": "Пополнить игровые звёзды (выбор пакета)",
    "stars_pack": "Купить пакет звёзд (только на экране пополнения)",
    "stars_withdraw": "Вывести звёзды (открывает игру; скрыта, пока вывода нет)",
    "luck_play": "Играть: открыть игру (только в профиле «Зоны удачи»)",
    "web_play": "Играть из веб-перехода: открыть мини-приложение",
    "offer_tries": "Купить 5 попыток (оффер новичку)",
    "luck_remind_off": "Не напоминать о бесплатной попытке (только в напоминании)",
    "luck_remind_on": "Напоминать о бесплатной попытке (только в напоминании)",
    "videos": "Купить видео",
    "videos_regular": "Видео: обычное",
    "videos_premium": "Видео: премиум (Telegram)",
    "video_custom": "Видео: своё количество",
    "samples": "Пробники (открыть мини-приложение)",
    "premium_list": "Премиум: список выпусков (Telegram)",
    "premium_card": "Премиум: карточка выпуска (только в списке выпусков)",
    "premium_buy": "Премиум: купить выпуск (только на карточке выпуска)",
    "full_access": "Полный доступ",
    "archive": "Мой архив",
    "web": "Веб-версия бота (Telegram)",
    "web_code": "Веб-версия: новый код для входа (только на экране веб-версии)",
}

# Actions of the premium videos (Telegram only): the Discord editor does not offer them.
PREMIUM_ACTIONS = frozenset({"videos_premium", "premium_list", "premium_card", "premium_buy"})
# Every action the Discord editor does not offer: the premium videos and the web version.
NOT_IN_DISCORD = PREMIUM_ACTIONS | {"web", "web_code", "web_play"}

SLOT_LABELS: dict[str, str] = {
    "play": "кнопка «Играть» (открывает игры)",
    "tries_packs": "пакеты попыток (1, 5, 10) с ценами",
    "star_packs": "пакеты звёзд для игр (из настройки)",
    "video_options": "кнопки количества видео",
    "video_more": "кнопка «Ещё 2 видео» с ценой (под купленным видео)",
    "discount_options": "кнопки количества видео с ценой со скидкой (скидка, выигранная в игре)",
    "premium_offers": "кнопки премиум-выпусков",
    "tariffs": "кнопки тарифов",
    "archive_pages": "листание архива",
    "langs": "кнопки языков",
    "web_open": "кнопка входа в веб-версию (одноразовая ссылка)",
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
