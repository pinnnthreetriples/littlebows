from shop_bot.services.seed_buttons import b, back

# The stars bought for the games (services/games/wallet.py): shown once they are credited.
WALLET_SCREENS: dict[str, dict] = {
    # «🍀 Зона удачи» in Telegram while the game is open (services/games/profile.py): the text is
    # the heading, the bot adds the player's numbers; sent as a rich message.
    "luck_profile": {
        "title": "Зона удачи (профиль)",
        "text": "🍀 Зона удачи",
        "rows": [
            [
                b("⭐ Пополнить", "sys:stars_topup", "primary"),
                b("💸 Вывести", "sys:stars_withdraw", "primary"),  # once the withdrawal is there
            ],
            [b("▶️ Играть", "sys:luck_play", "success")],
            [back("⬅️ Назад", "screen:main")],
        ],
    },
    # «Пополнить»: the owner's packs, each to the common payment screen.
    "stars_topup": {
        "title": "Пополнить звёзды",
        "text": "⭐ Сколько звёзд пополнить?",
        "rows": [[b("Пакеты", "slot:star_packs")], [back("⬅️ Назад", "sys:games")]],
    },
    # The bot's message once the stars withdrawal's days are over (services/games/withdraw_notice.py):
    # the days passed are added above the text, the button opens the game at the withdrawal.
    "withdraw_ready": {
        "title": "Вывод звёзд: время пришло",
        "text": "✅ Звёзды можно вывести",
        "rows": [[b("💸 Вывести", "sys:stars_withdraw", "primary")]],
    },
    "stars_bought": {
        "title": "Звёзды куплены",
        "text": "✅ Звёзды зачислены на игровой счёт!",
        "rows": [
            [b("🍀 К играм", "sys:games", "success")],
            [b("🏠 В главное меню", "screen:main")],
        ],
    },
}

# The secret room's star wheel (services/games/room.py): (stars, weight) of the sectors 1..6 in
# order (the owner may then have 4..12). No empty sector: every key pays 100..750 stars (average
# 120.90 stars/key). The two huge sectors, 2500 and 10 000, are gone (migration zb7roomtop): the
# big win is the jackpot's now (games/jackpot.py). Paired with `PAID_WEIGHTS`
# (seed_games_pool.py) at 25 stars/spin this keeps paid RTP around 42.6%.
ROOM_SECTORS: tuple[tuple[int, int], ...] = (
    (100, 6830),
    (200, 450),
    (125, 1600),
    (750, 60),
    (150, 900),
    (350, 160),
)
