"""The words of the report on the purchases and the players (stats_report.py)."""

from datetime import UTC, tzinfo

from shop_bot.db.models.shop_log import ShopLog
from shop_bot.handlers.admin.stats_report_text import DAY_NAMES, joined, named, share
from shop_bot.repos.shop_report import Asked
from shop_bot.services.games.shop_report import ShopReport

PLACES = {
    "bot": "бот",
    "home": "главная",
    "wheel": "колесо",
    "sapper": "«Сапёр»",
    "room": "секретное колесо",
    "profile": "профиль",
    "staking": "задания",
}
UNKNOWN = "место неизвестно"
WITHDRAWALS = {
    "not_ready": "срок не подошёл",
    "below_min": "меньше минимума",
    "deposit_required": "не было пополнений",
    "wager_required": "мало сыграно",
    "refused": "другой отказ",
    "failed": "ошибка сервера",
}
SETTINGS = {
    "game_try_price_stars": "цена попытки, ⭐",
    "game_try_price_cents": "цена попытки, центы",
    "game_star_packs": "пакеты звёзд",
    "newbie_chests_price": "цена «открыть все» сундуки",
    "stoploss_enabled": "недельная коррекция",
    "first_paid_plays": "первые платные игры",
    "first_paid_boost_pct": "усиление первых платных игр",
    "new_games_enabled": "игра для всех",
    "sapper_enabled": "«Сапёр» для всех",
    "withdraw_days": "срок вывода, дней",
    "withdraw_min": "минимум вывода, ⭐",
    "withdraw_wager_x": "отыгрыш перед выводом",
    "room_top_deposit": "порог крупных секторов, ⭐",
    "room_free_cap": "предел без пополнений, ⭐",
    "video_price_stars": "цена видео, ⭐",
    "video_price_cents": "цена видео, центы",
    "game_week_video_cap": "лимит видео в неделю",
    "game_day_bonus_cap": "лимит попыток в день",
    "game_week_video_budget": "общий запас видео",
}
FIELDS = {
    "weight": "шанс",
    "paid_weight": "шанс за звёзды",
    "videos_count": "видео",
    "tries_count": "попытки",
    "discount_pct": "скидка",
}


def _asked(one: Asked) -> str:
    place = PLACES.get(one.origin or "", UNKNOWN)
    return f"• {place}: счетов {one.made}, оплачено {one.paid} ({share(one.paid, one.made)}), {one.stars} ⭐"


def _prize(data: dict) -> str:
    if data.get("gone"):
        return f"приз №{data['id']} удалён"
    given = ", ".join(f"{name} {data[key]}" for key, name in FIELDS.items() if key in data)
    return f"приз №{data['id']}{' добавлен' if data.get('new') else ''}: {given or 'название'}"


def _change(line: ShopLog) -> str:
    data = line.data
    if line.kind == "setting":
        name = SETTINGS.get(data["key"], data["key"])
        return f"{name}: {data['old'] or 'пусто'} → {data['new'] or 'пусто'}"
    if line.kind == "sectors":
        return "секретное колесо: новые сектора"
    return _prize(data) if line.kind == "prize" else "призы игры: название или включение"


def _edit(line: ShopLog, tz: tzinfo) -> str:
    at = line.created_at.replace(tzinfo=UTC).astimezone(tz)
    who = f", админ {line.admin_id}" if line.admin_id else ""
    return f"• {at:%d.%m %H:%M}{who}: {_change(line)}"


def shop_text(r: ShopReport, title: str, days: int, tz: tzinfo) -> str:
    sent, came = r.reminded
    count = {kind: lines for kind, (lines, _) in r.log.items()}
    gifts, tries = r.log.get("tries", (0, 0))
    bought = [_asked(one) for one in r.invoices] or ["Счетов не было."]
    edits = [_edit(line, tz) for line in r.edits] or ["Не меняли."]
    return joined(
        [
            [f"📈 {title} за {DAY_NAMES[days]}"],
            ["Где просят счёт", *bought, f"Магазин в игре открывали: {named(r.opened, PLACES)}."],
            [
                "Игроки",
                f"Заблокировали бота {count.get('blocked', 0)}, вернулись {count.get('back', 0)}.",
                f"Забанено {count.get('banned', 0)}, разбанено {count.get('unbanned', 0)}.",
                f"Напомнили о бесплатной попытке {sent}, сыграли за сутки {came} ({share(came, sent)}).",
                f"Подарено попыток: {tries} (подарков {gifts}).",
                f"Отказы в выводе звёзд: {named(r.withdrawals, WITHDRAWALS)}.",
            ],
            ["Последние правки", *edits],
        ]
    )
