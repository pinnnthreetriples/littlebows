MANAGER_URL = "url:https://t.me/nikkka8cc"


BACK_ICON = "5249324237650414347"  # the premium arrow every back/cancel button wears by default


def b(text: str, action: str, style: str | None = None, icon: str | None = None) -> dict:
    return {"text": text, "action": action, "style": style, "icon": icon}


def back(text: str, action: str) -> dict:
    """A back or cancel button: red, with the premium arrow, like those in production."""
    return b(text, action, "danger", BACK_ICON)


BACK_MAIN = back("⬅️ Назад", "screen:main")
BACK_PROFILE = back("⬅️ Назад", "sys:profile")

BACK_VIDEOS = back("⬅️ Назад", "sys:videos")
VIDEO_SCREENS: dict[str, dict] = {
    "videos": {
        "title": "Купить видео",
        "text": "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nВыберите количество:",
        "rows": [
            [b("Количество", "slot:video_options")],
            [b("✍️ Своё количество", "sys:video_custom", "success")],
            [BACK_MAIN],
        ],
    },
    "video_count": {
        "title": "Видео: своё количество",
        "text": "✍️ Отправьте количество видео сообщением.",
        "rows": [[BACK_VIDEOS]],
    },
    "pay": {
        "title": "Оплата",
        "text": "Выберите способ оплаты. После оплаты выдача начнётся автоматически.",
        "rows": [
            [b("⭐ Оплатить звёздами", "sys:pay_stars", "success")],
            [b("💲 Оплатить CryptoBot", "sys:pay_crypto", "primary")],
            [b("🎁 Получить бесплатно", "sys:pay_free", "success")],  # only at a 100% promo code
            [b("🏷 Ввести промокод", "sys:promo_enter")],
            [b("✖️ Убрать промокод", "sys:promo_clear")],  # only while a promo code is applied
            [back("⬅️ Назад", "sys:pay_back")],
        ],
    },
    "promo_ask": {
        "title": "Ввод промокода",
        "text": "🏷 Отправьте промокод сообщением.",
        "rows": [[back("⬅️ Назад", "sys:pay_methods")]],
    },
    "pay_invoice": {
        "title": "Счёт на оплату",
        "text": "Нажмите «Перейти к оплате» — после оплаты заказ придёт сюда автоматически.",
        "rows": [
            [b("💳 Перейти к оплате", "sys:pay_go", "success")],  # the bot puts the link in
            [b("🔄 Проверить оплату", "sys:pay_check")],
            [back("⬅️ Другой способ", "sys:pay_methods")],
        ],
    },
    "video_bought": {
        "title": "Видео: выданы",
        "text": "✅ Спасибо за покупку!",
        "rows": [[b("🎬 Мои видео", "sys:my_videos")], [b("🏠 В главное меню", "screen:main")]],
    },
    "my_videos": {
        "title": "Мои видео",
        "text": "🎬 Ваши видео, новые сверху:",
        "rows": [[b("Листание", "slot:video_pages")], [BACK_PROFILE]],
    },
}

SCREENS: dict[str, dict] = {
    "language": {
        "title": "Выбор языка",
        "text": "🌐 Choose your language · Выберите язык",
        "rows": [[b("Языки", "slot:langs")]],
    },
    "main": {
        "title": "Главное меню",
        "text": "Добро пожаловать в магазин! Измените этот текст в режиме правки.",
        "rows": [
            [b("🎰 Испытать удачу", "sys:games")],
            [b("👤 Профиль", "sys:profile")],
            [b("❓ Помощь", "screen:help")],
            [b("🎬 Купить видео", "sys:videos")],
        ],
    },
    "games": {
        "title": "Игры",
        "text": (
            "🎰 Испытай удачу\n\n"
            "Колесо фортуны, кости и сапёр. В каждой игре — бесплатная попытка, "
            "а призы — видео из архива."
        ),
        "rows": [[b("Играть", "slot:play")], [BACK_MAIN]],
    },
    **VIDEO_SCREENS,
    "profile": {
        "title": "Профиль",
        "text": "👤 Ваш профиль",
        "rows": [
            [b("📜 История заказов", "sys:orders")],
            [b("🎬 Мои видео", "sys:my_videos")],
            [b("🌐 Язык", "sys:language")],
            [BACK_MAIN],
        ],
    },
    "orders": {
        "title": "История заказов",
        "text": "Ваши заказы. Нажмите на заказ, чтобы открыть его.",
        "rows": [[b("Список заказов", "slot:orders")], [BACK_PROFILE]],
    },
    "order": {
        "title": "Заказ",
        "text": "",
        "rows": [[back("⬅️ Назад", "sys:orders")]],
    },
    "help": {
        "title": "Помощь",
        "text": "Если возникли вопросы, напишите менеджеру.",
        "rows": [[b("💬 Связаться с менеджером", MANAGER_URL, "primary")], [BACK_MAIN]],
    },
}

# The games, off until the owner sets prizes: (kind, title). Every game starts with these
# stake tiers: (title, price in cents).
GAMES = (("wheel", "Колесо фортуны"), ("dice", "Кости"), ("mines", "Сапёр"))
GAME_TIERS = (("Бронза", 100), ("Серебро", 300), ("Золото", 1000))
