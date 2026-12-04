from shop_bot.services.seed_buttons import b, back

# Screens of the premium videos (services/premium.py, services/premium_card.py). The migrations
# u4premium and u5premiumscreens insert them into databases that already exist, frozen there as
# written here.
HOME = b("🏠 В главное меню", "screen:main")
SUPPORT = b("✉️ Написать менеджеру", "screen:support", "primary")
TO_LIST = back("⬅️ Назад", "sys:premium_list")
PREMIUM_SCREENS: dict[str, dict] = {
    "premium_bought": {
        "title": "Премиум: выдан",
        "text": "✅ Спасибо за покупку! Премиум-видео уже в чате.",
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [HOME]],
    },
    "premium_oversold": {
        "title": "Премиум: копии закончились",
        "text": "Копии закончились. Обратитесь в поддержку.",
        "rows": [[SUPPORT], [HOME]],
    },
    "premium_list": {
        "title": "Премиум: список выпусков",
        "text": "💎 Премиум-видео\n\nВыберите выпуск:",
        "rows": [[b("Выпуски", "slot:premium_offers")], [back("⬅️ Назад", "sys:videos")]],
    },
    "premium_card": {
        "title": "Премиум: карточка выпуска",
        "text": "Эксклюзивное видео в ограниченном тираже.",
        "rows": [[b("💎 Купить", "sys:premium_buy", "success")], [TO_LIST]],
    },
    "premium_sold_out": {
        "title": "Премиум: распродано",
        "text": "🔥 Распродано. Все копии этого выпуска уже куплены.",
        "rows": [[TO_LIST]],
    },
    "premium_owned": {
        "title": "Премиум: уже у вас",
        "text": "✅ Это видео уже у вас: оно лежит в разделе «Мой архив».",
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [TO_LIST]],
    },
    "premium_undelivered": {
        "title": "Премиум: не удалось выдать",
        "text": (
            "Оплата получена, но отправить видео не получилось. "
            "Напишите в поддержку: мы выдадим видео или вернём деньги."
        ),
        "rows": [[SUPPORT], [HOME]],
    },
    "premium_duplicate": {
        "title": "Премиум: повторная оплата",
        "text": (
            "Это видео у вас уже есть: оно лежит в разделе «Мой архив». "
            "Повторная оплата будет возвращена, напишите в поддержку."
        ),
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [SUPPORT], [HOME]],
    },
}
