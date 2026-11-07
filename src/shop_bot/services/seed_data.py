BACK_ICON = "5249324237650414347"  # the premium arrow every back/cancel button wears by default


def b(text: str, action: str, style: str | None = None, icon: str | None = None) -> dict:
    return {"text": text, "action": action, "style": style, "icon": icon}


def back(text: str, action: str) -> dict:
    """A back or cancel button: red, with the premium arrow, like those in production."""
    return b(text, action, "danger", BACK_ICON)


BACK_MAIN = back("⬅️ Назад", "screen:main")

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
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [b("🏠 В главное меню", "screen:main")]],
    },
    "videos_soon": {
        "title": "Видео: скоро будет",
        "text": "🎬 Купить видео\n\nСкоро будет! Видео пока готовятся — загляните позже.",
        "rows": [[BACK_MAIN]],
    },
}

BACK_FULL_ACCESS = back("⬅️ Назад", "sys:full_access")
FULL_ACCESS_SCREENS: dict[str, dict] = {
    "full_access": {
        "title": "Полный доступ",
        "text": "💎 Полный доступ\n\nВыберите тариф:",
        "rows": [[b("Тарифы", "slot:tariffs")], [BACK_MAIN]],
    },
    "full_access_soon": {
        "title": "Полный доступ: скоро",
        "text": "💎 Полный доступ\n\nСкоро здесь появятся тарифы.",
        "rows": [[BACK_MAIN]],
    },
    "full_access_owned": {
        "title": "Полный доступ: уже куплено",
        "text": "✅ Уже куплено. Ваша ссылка на архив:",
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [BACK_FULL_ACCESS]],
    },
    "full_access_bought": {
        "title": "Полный доступ: выдан",
        "text": "✅ Спасибо за покупку! Ваша ссылка на архив:",
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [b("🏠 В главное меню", "screen:main")]],
    },
}
# The tariffs seeded once, with no link and no prices: the owner fills them in (buyers do not see
# a tariff until then). `TARIFFS_SEEDED` is the setting that remembers it was done.
TARIFFS = tuple(f"Тариф {n}" for n in range(1, 6))
TARIFF_DESCRIPTION = "Описание тарифа. Измените его в админке."
TARIFFS_SEEDED = "tariffs_seeded"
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
    "captcha": {
        "title": "Проверка нового пользователя",
        "text": "🔐 Введите пять цифр с картинки сообщением, чтобы продолжить. Код действует 5 минут.",
        "rows": [],
    },
    "captcha_locked": {
        "title": "Проверка: попытки исчерпаны",
        "text": "Попытки закончились. Через 5 минут нажмите /start и получите новую картинку.",
        "rows": [],
    },
    "language": {
        "title": "Выбор языка",
        "text": "🌐 Choose your language · Выберите язык",
        "rows": [[b("Языки", "slot:langs")]],
    },
    "main": {
        "title": "Главное меню",
        "text": "Добро пожаловать! Выберите раздел в меню внизу.",
        # The rows are the reply keyboard under the chat (handlers/user/menu.py).
        "rows": [
            [
                b("🎬 Купить видео", "sys:videos", "success"),
                b("🍀 Зона удачи", "sys:games", "success"),
            ],
            [
                b("📂МОЙ АРХИВ📂", "sys:archive"),
                b("💎 Полный доступ", "sys:full_access", "primary"),
            ],
            [b("🌐 EN / RU", "sys:language"), b("💬 Поддержка", "sys:support")],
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
    **FULL_ACCESS_SCREENS,
    "archive": {
        "title": "Мой архив",
        "text": "📂МОЙ АРХИВ📂",
        "rows": [
            [b("Листание", "slot:archive_pages")],
            [b("🔄 Обновить", "sys:archive")],
            [BACK_MAIN],
        ],
    },
    "support": {
        "title": "Поддержка",
        "text": "Отправь вопрос, фото или видео одним сообщением. /cancel — отмена.",
        "rows": [[BACK_MAIN]],
    },
    "support_sent": {
        "title": "Поддержка: отправлено",
        "text": "✅ Сообщение отправлено. Ответ придёт вам в Telegram.",
        "rows": [[b("🏠 В главное меню", "screen:main")]],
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
