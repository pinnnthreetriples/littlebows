MANAGER_URL = "url:https://t.me/nikkka8cc"


def b(text: str, action: str, style: str | None = None) -> dict:
    return {"text": text, "action": action, "style": style}


BACK_MAIN = b("⬅️ Назад", "screen:main")
BACK_PROFILE = b("⬅️ Назад", "sys:profile")

SCREENS: dict[str, dict] = {
    "main": {
        "title": "Главное меню",
        "text": "Добро пожаловать в магазин! Измените этот текст в режиме правки.",
        "rows": [
            [b("🛍 Каталог товаров", "sys:catalog", "primary")],
            [b("👤 Профиль", "sys:profile")],
            [b("❓ Помощь", "screen:help")],
        ],
    },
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
            [b("⬅️ Назад", "sys:catalog")],
        ],
    },
    "confirm": {
        "title": "Подтверждение покупки",
        "text": "Проверьте покупку:",
        "rows": [
            [b("✅ Оплатить с баланса", "sys:pay_balance", "success")],
            [b("💳 Пополнить баланс", "sys:topup")],
            [b("⬅️ Назад", "sys:back_product")],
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
            [b("🎟 Активация промокода", "sys:promo")],
            [b("💳 Пополнить баланс", "sys:topup", "success")],
            [b("👥 Реферальная система", "sys:referral")],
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
        "rows": [[b("⬅️ Назад", "sys:orders")]],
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
        "rows": [[b("Суммы", "slot:amounts")], [b("⬅️ Назад", "sys:topup")]],
    },
    "topup_invoice": {
        "title": "Счёт на оплату",
        "text": "После оплаты нажмите «Проверить оплату» — баланс пополнится автоматически.",
        "rows": [],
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
}

DEMO_PRODUCTS = 12
