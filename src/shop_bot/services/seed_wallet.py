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
            [b("🎟 Купить попытки", "sys:tries", "primary")],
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
    # The tries' own payment screen: the account of won stars first (services/games/tries_for_stars.py),
    # then the two ways of «pay», which is the screen of everything else. The migration zu1payaccount
    # made it of the owner's «pay» for the databases that existed.
    "pay_tries": {
        "title": "Оплата попыток",
        "text": "Выбери способ оплаты. После оплаты выдача начнётся автоматически.",
        "rows": [
            [b("💰 Оплатить со счёта", "sys:pay_account", "success")],
            [b("💲 Оплатить CryptoBot", "sys:pay_crypto", "primary")],
            [b("⭐ Оплатить звёздами", "sys:pay_stars", "success")],
            [b("🎁 Получить бесплатно", "sys:pay_free", "success")],
            [b("🏷 Ввести промокод", "sys:promo_enter")],
            [b("✖️ Убрать промокод", "sys:promo_clear")],
            [back("⬅️ Назад", "sys:pay_back")],
        ],
    },
    # What is taken and what is left stand above the text (services/account_pay.py).
    "pay_account": {
        "title": "Оплата попыток: со счёта",
        "text": "Попытки придут сразу.",
        "rows": [
            [b("✅ Купить", "sys:pay_account_buy", "success")],
            [back("⬅️ Другой способ", "sys:pay_methods")],
        ],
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

# The secret room's star wheel (services/games/room.py): (stars, weight) of the sectors 1..8 in
# order (the owner may then have 4..12), small and big in turn. No empty sector: every key pays
# 100..750 stars (average 120.90 stars/key). The huge sectors, 2500 and 10 000, are gone
# (zb7roomtop); 250 and 500 came (zb8room8).
# Paired with `PAID_WEIGHTS` (seed_games_pool.py) at 25 stars/spin this keeps paid RTP around 42.6%.
ROOM_SECTORS: tuple[tuple[int, int], ...] = (
    (100, 7630),
    (500, 40),
    (125, 760),
    (250, 100),
    (750, 60),
    (150, 900),
    (350, 160),
    (200, 350),
)
