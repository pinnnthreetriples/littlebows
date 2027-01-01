"""How the admins' journal names things: the actions, and the settings an admin can change.

A setting whose value must never be shown (a token, a login, a password) is `HIDDEN`: its row only
says that it changed. A setting in neither `SETTINGS` nor `SILENT` leaves no row at all, so a new
secret cannot slip through; tests/unit/test_admin_journal.py asks for every key with a default."""

from collections.abc import Callable

from shop_bot.services.pricing import usd

ACTIONS = {
    "setting": "настройка",
    "payout_sent": "выплата отправлена",
    "payout_back": "выплата отклонена, звёзды возвращены",
    "payout_ban": "выплата отклонена, игрок заблокирован",
    "payout_lost": "выплата отклонена, звёзды списаны",
    "ban": "заблокирован",
    "unban": "разблокирован",
    "videos": "выданы видео",
    "tries": "выданы попытки",
    "admin_add": "новый админ",
    "admin_remove": "убран из админов",
    "backup": "скачана копия базы",
    "pool_add": "бот добавлен в обойму",
    "pool_remove": "бот убран из обоймы",
    "promo_add": "создан промокод",
    "promo_edit": "изменён промокод",
    "promo_delete": "удалён промокод",
    "tariff_add": "создан тариф",
    "tariff_edit": "изменён тариф",
    "tariff_delete": "удалён тариф",
    "premium_edit": "изменён выпуск",
    "premium_refund": "возврат отмечен обработанным",
    "game_edit": "изменена игра",
    "prize_add": "добавлен приз",
    "prize_edit": "изменён приз",
    "prize_delete": "удалён приз",
    "wheel": "изменены шансы",
    "scenario_add": "создан сценарий новичка",
    "scenario_edit": "изменён сценарий новичка",
    "scenario_delete": "удалён сценарий новичка",
    "broadcast": "отправлена рассылка",
    "repeat_edit": "повторяющаяся рассылка",
    "repeat_delete": "удалена рассылка",
    "notice_edit": "изменено автоуведомление",
    "notice_delete": "удалено автоуведомление",
    "delivery_sent": "доставка отмечена завершённой",
    "delivery_retry": "доставка отправлена повторно",
    "archive": "архив видео",
    "channel": "канал видео",
    "starter": "подборка новичкам",
    "sample_edit": "изменён пробник",
    "sample_delete": "удалён пробник",
    "peek_edit": "изменено превью видео",
    "video_delete": "удалено видео из канала",
    "deleter_connect": "подключён аккаунт для удаления",
    "deleter_disconnect": "отключён аккаунт для удаления",
    "staff_add": "добавлен сотрудник",
    "staff_edit": "изменён сотрудник",
    "staff_link": "ссылка сотрудника",
    "staff_payout": "выплата зарплаты сотруднику",
    "staff_adjust": "корректировка баланса сотрудника",
    "staff_review": "проверка начисления сотрудника",
}

Show = Callable[[str], str]


def _switch(value: str) -> str:
    return "включено" if value == "1" else "выключено"


def _plain(value: str) -> str:
    return value or "не задано"


def _dollars(value: str) -> str:
    return usd(int(value)) if value.isdigit() else _plain(value)


def _stars(value: str) -> str:
    return f"{_plain(value)} ⭐"


def _limit(value: str) -> str:
    return "без лимита" if value in ("", "0") else value


def _tariff(value: str) -> str:
    return "не выбран" if value in ("", "0") else f"тариф №{value}"


HIDDEN: Show | None = None
STARS_BOT = "Бот для оплаты звёздами"
CLOUD = "Аккаунт Облака Mail.ru"
SETTINGS: dict[str, tuple[str, Show | None]] = {
    "stars_bot_token": (STARS_BOT, HIDDEN),
    "deleter_session": ("Сессия удаления видео", HIDDEN),
    "mailru_login": (CLOUD, HIDDEN),
    "mailru_app_password": (CLOUD, HIDDEN),
    "bot_description": ("Описание бота", HIDDEN),
    "bot_short_description": ("Короткое описание бота", HIDDEN),
    "cryptobot_enabled": ("Оплата через CryptoBot", _switch),
    "stars_enabled": ("Оплата звёздами", _switch),
    "stars_bot_limit": ("Лимит звёзд на одного бота", _limit),
    "invoice_minutes": ("Сколько минут действует счёт", _plain),
    "video_price_cents": ("Цена видео", _dollars),
    "video_price_stars": ("Цена видео", _stars),
    "video_options": ("Количества видео на кнопках", _plain),
    "video_min": ("Меньше всего видео в покупке", _plain),
    "video_max": ("Больше всего видео в покупке", _plain),
    "video_starter_enabled": ("Подборка новичкам", _switch),
    "video_starter_count": ("Первых видео новичку", _plain),
    "video_peek_enabled": ("Предпоказ видео в игре", _switch),
    "video_bought_month": ("Счётчик «куплено за месяц»", _plain),
    "video_in_stock": ("Счётчик «в наличии»", _plain),
    "video_bought_daily": ("Прибавка к счётчику за день", _plain),
    "premium_sales": ("Продажа премиума", _switch),
    "premium_hold_minutes": ("Резерв выпуска, минут", _plain),
    "premium_notify_sales": ("Сообщения о продаже премиума", _switch),
    "premium_hold_strikes": ("Неоплаченных резервов до паузы", _limit),
    "premium_default_price_stars": ("Цена нового выпуска", _stars),
    "premium_default_price_cents": ("Цена нового выпуска", _dollars),
    "premium_default_stock": ("Тираж нового выпуска", _plain),
    "game_try_price_cents": ("Цена попытки", _dollars),
    "game_try_price_stars": ("Цена попытки", _stars),
    "tries_account_enabled": ("Попытки со счёта", _switch),
    "game_star_packs": ("Пакеты игровых звёзд", _plain),
    "stoploss_enabled": ("Недельная поправка шансов", _switch),
    "stoploss_min_plays": ("Игр в неделю для поправки", _plain),
    "room_top_deposit": ("Покупок для крупных секторов", _stars),
    "room_free_cap": ("Крупнейший сектор без покупок", _stars),
    "first_paid_plays": ("Первых попыток с повышенным шансом", _plain),
    "first_paid_boost_pct": ("Повышенный шанс, %", _plain),
    "new_games_enabled": ("Игра для всех", _switch),
    "sapper_enabled": ("Сапёр для игроков", _switch),
    "video_price_tries": ("Цена видео в сундуках, попыток", _plain),
    "game_topup_enabled": ("Пополнение звёзд в игре", _switch),
    "withdraw_min": ("Наименьший вывод", _stars),
    "withdraw_require_deposit": ("Вывод только после покупки", _switch),
    "withdraw_wager_x": ("Множитель отыгрыша", _plain),
    "gift_super_stars": ("«Супер-приз»: потратить звёзд", _limit),
    "gift_super_videos": ("«Супер-приз»: видео", _plain),
    "gift_full_stars": ("«Полный доступ» в подарок: потратить звёзд", _limit),
    "gift_full_tariff": ("«Полный доступ» в подарок", _tariff),
    "luck_reminder_enabled": ("Напоминание об играх", _switch),
    "luck_reminder_hour": ("Час напоминания", _plain),
    "game_streak_bonus_enabled": ("Подарки за дни подряд", _switch),
    "game_week_video_cap": ("Видео в неделю на игрока", _limit),
    "game_day_bonus_cap": ("Выигранных попыток в день", _limit),
    "game_week_video_budget": ("Бюджет видео в неделю", _limit),
    "reels_enabled": ("«Барабаны» для игроков", _switch),
    "reels_week_stars_cap": ("«Барабаны»: звёзд в неделю на игрока", _limit),
    "reels_week_video_cap": ("«Барабаны»: видео в неделю на игрока", _limit),
    "reels_day_tries_cap": ("«Барабаны»: выигранных попыток в день", _limit),
    "reels_big_stars": ("«Барабаны»: крупный приз от", _stars),
    "reels_fund_pct": ("«Барабаны»: доля потраченного на крупные, %", _plain),
    "reels_gears_enabled": ("«Барабаны»: «Лови шестерёнки»", _switch),
    "newbie_ping_no_luck": ("Сообщение «не открыл Зону удачи»", _switch),
    "newbie_ping_free_try": ("Сообщение «бесплатная попытка ждёт»", _switch),
    "newbie_ping_luck_discount": ("Сообщение «открыл, но не крутил»", _switch),
    "newbie_ping_left_try": ("Сообщение «осталась попытка»", _switch),
    "newbie_ping_burns": ("Сообщение «скидка сгорит»", _switch),
    "staff_stars_in_micros": ("ЗП: курс входа 1 ⭐ (микро-$)", _plain),
    "staff_stars_out_micros": ("ЗП: курс вывода 1 ⭐ (микро-$)", _plain),
    "staff_crypto_fee_bps": ("ЗП: комиссия CryptoBot (bps)", _plain),
}
# Kept by the bot itself, though an admin's press may write them too.
SILENT = frozenset({"stoploss_factor", "stoploss_at"})
