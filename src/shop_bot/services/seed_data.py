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

BACK_GAMES = back("⬅️ Назад", "sys:games")
LUCK_SCREENS: dict[str, dict] = {
    "tries": {
        "title": "Попытки в играх",
        "text": (
            "🎟 Попытки в играх\n\n"
            "Каждый день в каждой игре — одна бесплатная попытка, она обновляется в 00:00 по "
            "Москве. Купленные попытки подходят для любой игры и не сгорают.\n\n"
            "Сколько попыток купить?"
        ),
        "rows": [[b("Пакеты", "slot:tries_packs")], [BACK_GAMES]],
    },
    "tries_bought": {
        "title": "Попытки куплены",
        "text": "✅ Попытки зачислены!",
        "rows": [
            [b("🍀 К играм", "sys:games", "success")],
            [b("🏠 В главное меню", "screen:main")],
        ],
    },
    "luck_reminder": {
        "title": "Напоминание о бесплатной попытке",
        "text": "🍀 Бесплатная попытка снова доступна",
        "rows": [
            [b("Играть", "slot:play")],
            [b("🔕 Не напоминать", "sys:luck_remind_off")],  # shown while reminders are on
            [b("🔔 Напоминать", "sys:luck_remind_on")],  # shown while they are off
        ],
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
        "rows": [
            [b("Играть", "slot:play")],
            [b("🎟 Купить попытки", "sys:tries")],
            [BACK_MAIN],
        ],
    },
    **LUCK_SCREENS,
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

# The games and their prize pool (one tier): (kind, title). A prize is (videos, weight): 0 videos
# is «Пусто», the chance of a prize is weight / sum of weights. The wheel has 8 sectors; with these
# weights a try gives 0.83 videos on average (wheel), 0.89 (dice) and 0.85 (mines).
GAMES = (("wheel", "Колесо фортуны"), ("dice", "Кости"), ("mines", "Сапёр"))
TIER_TITLE = "Призы"
PRIZES: dict[str, tuple[tuple[int, int], ...]] = {
    "wheel": ((0, 50), (1, 22), (1, 12), (2, 6), (2, 4), (3, 3), (5, 2), (10, 1)),
    "dice": ((0, 50), (1, 30), (2, 12), (3, 5), (5, 2), (10, 1)),
    "mines": ((0, 55), (1, 32), (3, 11), (10, 2)),
}
