SYS_LABELS: dict[str, str] = {
    "catalog": "Каталог товаров",
    "back_product": "Назад к товару",
    "buy": "Купить (карточка товара)",
    "pay_balance": "Оплатить с баланса",
    "profile": "Профиль",
    "orders": "История заказов",
    "balance_history": "История баланса",
    "promo": "Активация промокода",
    "topup": "Пополнить баланс",
    "topup_cryptobot": "Пополнение через CryptoBot",
    "topup_stars": "Пополнение звёздами",
    "topup_sbp": "Пополнение по СБП",
    "check_topup": "Проверить пополнение",
    "pay_go": "Перейти к оплате (ссылка счёта; только на экране счёта)",
    "topup_again": "Создать новый счёт (только на экранах «срок истёк» и «отменён»)",
    "referral": "Реферальная система",
    "language": "Выбор языка",
    "games": "Игры (открыть мини-приложение)",
    "videos": "Купить видео",
    "video_custom": "Видео: своё количество",
    "video_stars": "Видео: оплатить звёздами (только на экране оплаты видео)",
    "video_balance": "Видео: оплатить с баланса (только на экране оплаты видео)",
    "my_videos": "Мои видео",
    "channel_copier": "Копирование каналов",
    "copier_new": "Копирование: начать",
    "copier_confirm_start": "Копирование: запустить (бесплатный запуск)",
    "copier_confirm_paid": "Копирование: запустить за цену (цена допишется к надписи)",
    "copier_filter_confirm": "Копирование: подтвердить фильтр удаления",
    "copier_filter_edit": "Копирование: изменить фильтр удаления",
    "copier_filter_cancel": "Копирование: отменить выборочное удаление",
    "copier_stop": "Копирование: остановить задачу",
}

SLOT_LABELS: dict[str, str] = {
    "items": "список товаров и листание",
    "play": "кнопка «Играть» (открывает игры)",
    "video_options": "кнопки количества видео",
    "video_pages": "листание купленных видео",
    "langs": "кнопки языков",
    "orders": "список заказов",
    "balance_pages": "листание истории баланса",
    "amounts": "суммы пополнения",
    "open_invoices": "неоплаченные счета (продолжить оплату)",
    "cancel_open": "отменить счета и создать новый",
    "copier_options": "параметры копирования (лимит, медиа, режим, защита)",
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
    "item": lambda value, _titles: f"товар №{value}",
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
