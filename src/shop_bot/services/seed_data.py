MANAGER_URL = "url:https://t.me/nikkka8cc"


BACK_ICON = "5249324237650414347"  # the premium arrow every back/cancel button wears by default


def b(text: str, action: str, style: str | None = None, icon: str | None = None) -> dict:
    return {"text": text, "action": action, "style": style, "icon": icon}


def back(text: str, action: str) -> dict:
    """A back or cancel button: red, with the premium arrow, like those in production."""
    return b(text, action, "danger", BACK_ICON)


BACK_MAIN = back("⬅️ Назад", "screen:main")
BACK_PROFILE = back("⬅️ Назад", "sys:profile")
BACK_SCRIPTS = back("⬅️ Назад в Скрипты", "screen:custom1")
OTHER_METHOD = back("⬅️ Другой способ", "sys:topup")
# The bot gives «Создать новый счёт» the amount and the method of the invoice that died.
AGAIN_ROWS = [[b("🔁 Создать новый счёт", "sys:topup_again", "success")], [OTHER_METHOD]]
LIMIT_ROWS = [
    [b("Продолжить оплату счетов", "slot:open_invoices")],
    [b("Отменить и создать новый", "slot:cancel_open")],
    [OTHER_METHOD],
]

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
    "video_confirm": {
        "title": "Видео: оплата",
        "text": "После оплаты выдача начнется автоматически.",
        "rows": [
            [b("⭐ Оплатить звёздами", "sys:video_stars", "success")],
            [b("💰 Оплатить с баланса", "sys:video_balance")],
            [BACK_VIDEOS],
        ],
    },
    "video_invoice": {
        "title": "Видео: счёт",
        "text": "Нажмите «Оплатить» — после оплаты видео придут сюда автоматически.",
        "rows": [[b("⭐ Оплатить", "sys:pay_go", "success")], [BACK_VIDEOS]],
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
            [b("🛍 Каталог товаров", "sys:catalog", "primary")],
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
            "Колесо фортуны, кости и сапёр. Первая попытка в каждой игре — бесплатно, "
            "дальше выбирайте ставку: чем выше, тем ценнее призы."
        ),
        "rows": [[b("Играть", "slot:play")], [BACK_MAIN]],
    },
    **VIDEO_SCREENS,
    "catalog": {
        "title": "Каталог товаров",
        "text": "Выберите товар:",
        "rows": [[b("Список товаров", "slot:items")], [BACK_MAIN]],
    },
    "product": {
        "title": "Карточка товара",
        "text": "",
        "rows": [
            [b("🛒 Купить", "sys:buy", "success")],
            [back("⬅️ Назад", "sys:catalog")],
        ],
    },
    "confirm": {
        "title": "Подтверждение покупки",
        "text": "Проверьте покупку:",
        "rows": [
            [b("✅ Оплатить с баланса", "sys:pay_balance", "success")],
            [b("💳 Пополнить баланс", "sys:topup")],
            [back("⬅️ Назад", "sys:back_product")],
        ],
    },
    "bought": {
        "title": "Покупка оформлена",
        "text": "Спасибо за покупку!",
        "rows": [[b("📜 История заказов", "sys:orders")], [b("🏠 В главное меню", "screen:main")]],
    },
    "profile": {
        "title": "Профиль",
        "text": "👤 Ваш профиль",
        "rows": [
            [b("📜 История заказов", "sys:orders")],
            [b("🧾 История баланса", "sys:balance_history")],
            [b("🎬 Мои видео", "sys:my_videos")],
            [b("🎟 Активация промокода", "sys:promo")],
            [b("💳 Пополнить баланс", "sys:topup", "success")],
            [b("👥 Реферальная система", "sys:referral")],
            [b("🌐 Язык", "sys:language")],
            [BACK_MAIN],
        ],
    },
    "orders": {
        "title": "История заказов",
        "text": "Ваши заказы. Нажмите на заказ, чтобы открыть его.",
        "rows": [[b("Список заказов", "slot:orders")], [BACK_PROFILE]],
    },
    "balance_history": {
        "title": "История баланса",
        "text": "Ваши движения по балансу, новые сверху.",
        "rows": [[b("Листание", "slot:balance_pages")], [BACK_PROFILE]],
    },
    "order": {
        "title": "Заказ",
        "text": "",
        "rows": [[back("⬅️ Назад", "sys:orders")]],
    },
    "promo": {
        "title": "Активация промокода",
        "text": "Отправьте промокод сообщением. Скидка применится к следующей покупке.",
        "rows": [[BACK_PROFILE]],
    },
    "topup": {
        "title": "Пополнение баланса",
        "text": "Выберите способ пополнения:",
        "rows": [
            [b("🤖 CryptoBot", "sys:topup_cryptobot")],
            [b("⭐ Звёзды", "sys:topup_stars")],
            [b("🏦 СБП", "sys:topup_sbp")],
            [BACK_PROFILE],
        ],
    },
    "topup_amount": {
        "title": "Сумма пополнения",
        "text": "Выберите сумму или отправьте свою сообщением:",
        "rows": [[b("Суммы", "slot:amounts")], [back("⬅️ Назад", "sys:topup")]],
    },
    "topup_invoice": {
        "title": "Счёт на оплату",
        "text": "После оплаты нажмите «Проверить оплату» — баланс пополнится автоматически.",
        "rows": [
            [b("💳 Перейти к оплате", "sys:pay_go", "success")],  # the bot puts the link in
            [b("🔄 Проверить оплату", "sys:check_topup")],
            [OTHER_METHOD],
        ],
    },
    "topup_expired": {
        "title": "Счёт: срок истёк",
        "text": "Срок действия счёта истёк. Создайте новый — это займёт секунду.",
        "rows": AGAIN_ROWS,
    },
    "topup_cancelled": {
        "title": "Счёт: отменён",
        "text": "Этот счёт отменён. Создайте новый — это займёт секунду.",
        "rows": AGAIN_ROWS,
    },
    "topup_limit": {
        "title": "Счёт: есть неоплаченные",
        "text": "У вас есть неоплаченные счета:",
        "rows": LIMIT_ROWS,
    },
    "topup_limit_expiring": {
        "title": "Счёт: неоплаченные скоро истекут",
        "text": "Неоплаченные счета скоро истекут.",
        "rows": LIMIT_ROWS,
    },
    "referral": {
        "title": "Реферальная система",
        "text": "Приглашайте друзей по своей ссылке и получайте процент с их покупок.",
        "rows": [[BACK_PROFILE]],
    },
    "help": {
        "title": "Помощь",
        "text": "Если возникли вопросы, напишите менеджеру.",
        "rows": [[b("💬 Связаться с менеджером", MANAGER_URL, "primary")], [BACK_MAIN]],
    },
    "channel_copier": {
        "title": "Копирование каналов",
        "text": (
            "📋 Копирование Telegram-каналов\n\n"
            "Перенос постов из любого канала в ваш канал с сохранением текста, "
            "форматирования, фото, видео и альбомов.\n\n"
            "📌 Как настроить:\n"
            "1. Добавьте в ваш целевой канал администраторами нашего бота И аккаунт-копировщик "
            "(его @username указан ниже) с правами «Публикация сообщений» и «Удаление сообщений». "
            "Через аккаунт сохраняются премиум-эмодзи; если добавить только бота, они могут потеряться. "
            "Вы сами должны быть администратором этого канала.\n"
            "2. Нажмите «🚀 Начать копирование» ниже и отправьте ссылки на каналы."
        ),
        "rows": [
            [b("🚀 Начать копирование", "sys:copier_new", "primary")],
            [BACK_SCRIPTS],
        ],
    },
}

DEMO_PRODUCTS = 12

# The games, off until the owner sets prizes: (kind, title). Every game starts with these
# stake tiers: (title, price in cents).
GAMES = (("wheel", "Колесо фортуны"), ("dice", "Кости"), ("mines", "Сапёр"))
GAME_TIERS = (("Бронза", 100), ("Серебро", 300), ("Золото", 1000))
