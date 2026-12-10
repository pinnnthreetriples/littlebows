from shop_bot.services.seed_buttons import b, back

# The web version of the bot (webchat/): the one-time link is the slot's button, a new code
# comes under the text (handlers/user/web.py). The start-up seed adds it to every database.
WEB_SCREENS: dict[str, dict] = {
    "web": {
        "title": "Веб-версия",
        "text": (
            "🌐 Веб-версия\n\nЭтот же бот в браузере — на телефоне и на компьютере. Покупки, "
            "архив и игры общие с Telegram.\n\nКод для входа пригодится, если Telegram не "
            "открывается: сохраните его."
        ),
        "rows": [
            [b("Открыть", "slot:web_open")],
            [b("🔑 Код для входа", "sys:web_code")],
            [back("⬅️ Назад", "screen:main")],
        ],
    },
}
