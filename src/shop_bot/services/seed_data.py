from shop_bot.services.seed_buttons import b, back
from shop_bot.services.seed_premium import PREMIUM_SCREENS
from shop_bot.services.seed_video_note import NOTE_SCREENS
from shop_bot.services.seed_wallet import WALLET_SCREENS
from shop_bot.services.seed_web import WEB_SCREENS

BACK_MAIN = back("⬅️ Назад", "screen:main")

BACK_VIDEOS = back("⬅️ Назад", "sys:videos")
BACK_VIDEOS_REGULAR = back("⬅️ Назад", "sys:videos_regular")
ARCHIVE_HOME = [[b("📂МОЙ АРХИВ📂", "sys:archive")], [b("🏠 В главное меню", "screen:main")]]
SAMPLES = b("🎞 Пробники", "sys:samples")  # the bot hides it while no sample is shown
VIDEO_SCREENS: dict[str, dict] = {
    "videos": {
        "title": "Купить видео",
        "text": "Выберите, какое видео вы хотите.",
        "rows": [
            [b("Обычное видео", "sys:videos_regular")],
            [b("Премиум видео", "sys:videos_premium", "success")],
            [SAMPLES],
            [BACK_MAIN],
        ],
    },
    "videos_regular": {
        "title": "Видео: обычное",
        # {bought} and {stock} are the owner's numbers (services/video_counts.py): a line whose
        # number is not set is not shown.
        "text": (
            "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\n"
            "Купили за месяц: {bought}\nВ наличии: {stock}\nВыдача: сразу после успешной оплаты"
            "\n\nВыберите количество:"
        ),
        "rows": [
            [b("Количество", "slot:video_options")],
            [b("✍️ Своё количество", "sys:video_custom", "success")],
            [SAMPLES],
            [BACK_VIDEOS],
        ],
    },
    "premium_empty": {
        "title": "Видео: премиум раскуплен",
        "text": "Премиум-видео раскуплены. Ожидайте пополнения эксклюзива.",
        "rows": [[BACK_VIDEOS]],
    },
    "video_count": {
        "title": "Видео: своё количество",
        "text": "✍️ Отправьте количество видео сообщением.",
        "rows": [[BACK_VIDEOS_REGULAR]],
    },
    "pay": {
        "title": "Оплата",
        "text": "Выберите способ оплаты. После оплаты выдача начнётся автоматически.",
        "rows": [
            [b("⭐ Оплатить звёздами", "sys:pay_stars", "success")],
            [b("💲 Оплатить CryptoBot", "sys:pay_crypto", "primary")],
            [b("💲 Оплатить криптой", "sys:pay_heleket", "primary")],  # Discord only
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
        # «Ещё 2 видео — цена» stands only under bought videos (services/videos.py `more_rows`).
        "rows": [[b("Ещё видео", "slot:video_more")], *ARCHIVE_HOME],
    },
    "videos_soon": {
        "title": "Видео: скоро будет",
        "text": "🎬 Купить видео\n\nСкоро будет! Видео пока готовятся — загляните позже.",
        "rows": [[BACK_VIDEOS]],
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
        "rows": [*ARCHIVE_HOME],
    },
}
# The tariffs seeded once, with no link and no prices: the owner fills them in (buyers do not see
# a tariff until then). `TARIFFS_SEEDED` is the setting that remembers it was done.
TARIFFS = tuple(f"Тариф {n}" for n in range(1, 6))
TARIFF_DESCRIPTION = "Описание тарифа. Измените его в админке."
TARIFFS_SEEDED = "tariffs_seeded"
# The setting with the moment (ISO, naive UTC) the visits to the sections began to be recorded.
VISITS_SINCE = "visits_since"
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
    "newbie_offer": {
        "title": "Оффер новичку",
        "text": "Сутки действует скидка 50% на первую покупку видео.",
        "rows": [
            [b("🎬 Купить видео −50%", "sys:videos_regular", "success")],
            [b("🎟 5 попыток", "sys:offer_tries")],
        ],
    },
    # A discount won in a game (services/game_discount_offer.py): {one} and {many} are what it
    # saves on one video and on {count} of them; the line is left out when they cannot be given.
    "game_discount": {
        "title": "Скидка из рулетки",
        "text": (
            "Действует 24 часа на любое количество обычных видео.\n\n"
            "💡 Скидка одна на всю покупку. На 1 видео она сэкономит {one}, на {count} видео — уже "
            "{many}. Бери от {count}!"
        ),
        "rows": [
            [b("Количество со скидкой", "slot:discount_options")],
            [b("✍️ Своё количество", "sys:video_custom")],
        ],
    },
    "luck_reminder": {
        "title": "Напоминание о бесплатной попытке",
        "text": "🍀 Бесплатная попытка снова доступна",
        "rows": [[b("Играть", "slot:play")]],
    },
}
# The newbie's timed messages (services/newbie_pings.py): the name goes before the text.
NEWBIE_PINGS_SINCE = "newbie_pings_since"  # when they began: older accounts get none
BUY_HALF = b("🎬 Купить видео −50%", "sys:videos_regular", "success")
PING_DISCOUNT = "дарю тебе личную скидку 50% на первую покупку видео. Она действует сутки."
PING_SCREENS: dict[str, dict] = {
    "ping_no_luck": {
        "title": "Новичку: скидка (Зону удачи не открывал)",
        "text": PING_DISCOUNT,
        "rows": [[BUY_HALF]],
    },
    "ping_free_try": {
        "title": "Новичку: бесплатная попытка ждёт",
        "text": "тебя ждёт бесплатная попытка 🎁",
        "rows": [[b("Играть", "slot:play")]],
    },
    "ping_luck_discount": {
        "title": "Новичку: скидка (не крутил)",
        "text": PING_DISCOUNT,
        "rows": [[BUY_HALF]],
    },
    "ping_left_try": {
        "title": "Новичку: осталась попытка",
        "text": "у тебя осталась попытка 🎯",
        "rows": [[b("Играть", "slot:play")]],
    },
    "ping_burns": {
        "title": "Новичку: скидка сгорит",
        "text": "скидка 50% сгорит через 3 часа ⏳",
        "rows": [[BUY_HALF]],
    },
}

SCREENS: dict[str, dict] = {
    "language": {
        "title": "Выбор языка",
        "text": "🌐 Choose your language\nВыберите язык",
        "rows": [[b("Языки", "slot:langs")]],
    },
    "welcome": {
        "title": "Приветствие",
        "text": (
            "Здесь закрытый архив приватных видео. В рулетке можно выиграть видео бесплатно — "
            "первая попытка уже твоя."
        ),
        "rows": [
            [b("🎁 Крутить бесплатно", "sys:welcome_play", "success")],
            [b("В меню", "screen:main")],
        ],
    },
    "main": {
        "title": "Главное меню",
        "text": "Выберите раздел в меню внизу.",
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
            [b("🌐 EN / RU", "sys:language"), b("💬 Поддержка", "screen:support")],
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
            [b("🎡 Колесо фортуны", "sys:wheel", "success")],  # Discord only
            [b("🎟 Купить попытки", "sys:tries")],
            [BACK_MAIN],
        ],
    },
    "wheel_spin": {
        "title": "Колесо фортуны",
        "text": "🎡 Колесо фортуны",
        "rows": [
            [b("🔄 Крутить ещё", "sys:wheel", "success")],  # only while a try is left
            [b("🎟 Купить попытки", "sys:tries")],
            [BACK_GAMES],
        ],
    },
    **LUCK_SCREENS,
    **PING_SCREENS,
    **VIDEO_SCREENS,
    **NOTE_SCREENS,
    **PREMIUM_SCREENS,
    **WEB_SCREENS,
    **WALLET_SCREENS,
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
    # The manager's account is the link of the first button (the owner changes it in «🎨 Тексты и
    # кнопки»); a button with an empty link stays hidden.
    "support": {
        "title": "Поддержка",
        "text": "💬 Поддержка\n\nЕсть вопрос или проблема? Напишите нашему менеджеру.",
        "rows": [[b("✉️ Написать менеджеру", "url:https://t.me/lbwssupport")], [BACK_MAIN]],
    },
}

# The games: (kind, title). They all draw from one prize pool, made with the wheel (the wheel's
# one tier, repos/games.py POOL_GAME). A prize is (videos, weight): 0 videos is «Пусто», the
# chance of a prize is weight / sum of weights. The wheel has 8 sectors; with these weights a try
# gives 0.83 videos on average. A bought try draws with the same weights at first (`paid_weight`);
# the pool keeps an empty prize, the one a play falls back to when the hidden limits take the
# others out (services/games/policy.py).
GAMES = (("wheel", "Колесо фортуны"), ("dice", "Кости"), ("mines", "Сапёр"))
TIER_TITLE = "Призы"
PRIZES: tuple[tuple[int, int], ...] = (
    (0, 50),
    (1, 22),
    (1, 12),
    (2, 6),
    (2, 4),
    (3, 3),
    (5, 2),
    (10, 1),
)
# The prizes of tries the newbies' scenarios play (services/games/scenarios.py): (tries, weight),
# the smallest weight, so other players win them rarely.
TRY_PRIZES: tuple[tuple[int, int], ...] = ((1, 1), (3, 1))
