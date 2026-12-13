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

# The secret room's star wheel as it shipped (services/games/room.py): (stars, weight) of the
# sectors 1..8 in order (the owner may then have 4..12); 0 stars is «пусто». The migration x7roomwheel writes the same rows.
ROOM_SECTORS: tuple[tuple[int, int], ...] = (
    (100, 1),
    (0, 30),
    (5, 25),
    (20, 10),
    (2, 30),
    (30, 6),
    (10, 15),
    (50, 3),
)
