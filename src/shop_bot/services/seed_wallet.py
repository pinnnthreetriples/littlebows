from shop_bot.services.seed_buttons import b

# The stars bought for the games (services/games/wallet.py): shown once they are credited.
WALLET_SCREENS: dict[str, dict] = {
    "stars_bought": {
        "title": "Звёзды куплены",
        "text": "✅ Звёзды зачислены на игровой счёт!",
        "rows": [
            [b("🍀 К играм", "sys:games", "success")],
            [b("🏠 В главное меню", "screen:main")],
        ],
    },
}
