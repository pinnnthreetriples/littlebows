from shop_bot.services.seed_buttons import b

# Screens of the premium videos (services/premium.py). The migration u4premium inserts them into
# databases that already exist, frozen there as written here.
PREMIUM_SCREENS: dict[str, dict] = {
    "premium_bought": {
        "title": "Премиум: выдан",
        "text": "✅ Спасибо за покупку! Премиум-видео уже в чате.",
        "rows": [[b("📂МОЙ АРХИВ📂", "sys:archive")], [b("🏠 В главное меню", "screen:main")]],
    },
    "premium_oversold": {
        "title": "Премиум: копии закончились",
        "text": "Копии закончились. Обратитесь в поддержку.",
        "rows": [
            [b("✉️ Написать менеджеру", "screen:support", "primary")],
            [b("🏠 В главное меню", "screen:main")],
        ],
    },
}
