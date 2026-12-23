"""The words of the report on a game (stats_report.py)."""

from datetime import UTC, tzinfo

from shop_bot.repos.game_report import Returned, Visits
from shop_bot.repos.room_report import STREAK
from shop_bot.services.games.policy import BONUS_DAY, BUDGET, VIDEO_WEEK
from shop_bot.services.games.prize import prize_name
from shop_bot.services.games.report import DRY, Drawn, Edit, Hats, Report
from shop_bot.services.games.room_report import RoomReport

DAY_NAMES = {1: "сутки", 7: "7 дней", 30: "30 дней"}
SOURCES = {"bought": "Купленные", "free": "Бесплатные", "bonus": "Выигранные"}
ORIGINS = {"bought": "купленные", "free": "бесплатные", "bonus": "выигранные"}
GIFTED = {STREAK: "подарок за дни подряд"}
CAPS = {VIDEO_WEEK: "видео за неделю", BONUS_DAY: "попытки за день", BUDGET: "общий запас видео"}
REFUSALS = {
    "no_tries": "нет попыток",
    "no_stars": "не хватило звёзд",
    "no_keys": "нет ключей",
    "price_changed": "сменилась цена",
    "refused": "другой отказ",
    "failed": "ошибка сервера",
}
SHORT = {"stars": "звёзд", "tries": "попыток", "keys": "ключей"}
NOTE = "Игры админов и игры до начала записи не считаются."
SOON = "ещё не посчитать"


def number(value: float) -> str:
    return f"{value:.1f}".replace(".", ",")


def percent(share: float | None) -> str:
    return SOON if share is None else f"{number(share * 100)}%"


def share(part: float, whole: float) -> str:
    return percent(part / whole if whole else None)


def named(found: dict[str, int], names: dict[str, str]) -> str:
    listed = sorted(found.items(), key=lambda item: -item[1])
    return ", ".join(f"{names.get(name, name)} {count}" for name, count in listed) or "нет"


def _limits(capped: dict[str, int]) -> str:
    """A play may have met several limits: each counts it."""
    found: dict[str, int] = {}
    for names, count in capped.items():
        for name in names.split(","):
            found[name] = found.get(name, 0) + count
    return named(found, CAPS)


def _tries(r: Report) -> list[str]:
    return [
        f"• {name}: {t.plays}, с призом {share(t.hits, t.plays)}, "
        f"дали {t.videos} видео и {t.tries} попыток"
        for source, name in SOURCES.items()
        if (t := r.tries.get(source)) is not None
    ]


def _money(r: Report) -> list[str]:
    return [
        "Отдача купленных попыток",
        f"Заплачено {r.money.cost} ⭐, выиграно на {r.money.worth:.0f} ⭐ (видео по цене ключа).",
        f"Факт: {percent(r.money.rate)}, план: {percent(r.money.plan)}.",
    ]


def _prize(drawn: Drawn) -> str:
    videos, tries, discount, coupon = drawn.prize
    name = prize_name(videos, tries, discount, coupon)
    return f"• {name}: {drawn.count} (план {number(drawn.expected)})"


def _edit(edit: Edit, tz: tzinfo) -> str:
    since = edit.since.replace(tzinfo=UTC).astimezone(tz)
    return (
        f"• с {since:%d.%m %H:%M}: игр {edit.plays}, с призом "
        f"{share(edit.hits, edit.plays)}, отдача {percent(edit.money.rate)}"
    )


def _back(name: str, found: Returned) -> str:
    if not found.players:
        return f"{name}: рано судить"
    return f"{name}: {found.came} из {found.players} ({share(found.came, found.players)})"


def _visits(v: Visits, plays: int) -> list[str]:
    lines = []
    if v.visits:
        lines = [
            f"Экран игры открывали {v.visits} раз, игр на раз: {number(plays / v.visits)}.",
            f"Доиграли {v.finished}, бросили посреди игры {v.left}. "
            f"Игра в среднем {v.average_ms / 1000:.0f} с.",
        ]
    if v.short:
        lines.append(f"Окно «не хватает»: {named(v.short, SHORT)}.")
    return lines


def _players(r: Report) -> list[str]:
    longest, had, stopped = r.dry
    return [
        "Игроки",
        f"Самая длинная серия без выигрыша: {longest}. Серия от {DRY} была у {had}, "
        f"после неё ушли {stopped}.",
        _back("Вернулись на следующие сутки", r.next_day),
        _back("Вернулись за неделю", r.week),
        *_visits(r.visits, r.plays),
    ]


def _gifts(r: Report) -> list[str]:
    given, used, stars = r.chests
    coupons, coupons_used = r.coupons
    v = r.videos
    return [
        "Видео и скидки",
        f"Видео: забрали {v.kept}, продали за ключ {v.sold}, ушло в чат без выбора {v.late}.",
        f"Скидка с сундуками: {given}, купили по ней {used}, на {stars} ⭐.",
        f"Купоны: {coupons}, использовали {coupons_used}.",
    ]


def _hats(hats: Hats) -> list[str]:
    first = ", ".join(
        f"№{int(place) + 1} {n}" for place, n in sorted(hats.first.items(), key=lambda i: -i[1])
    )
    return [
        "Шляпы",
        f"В среднем открыли {number(hats.opened / hats.games)}, не доиграли {hats.unfinished}.",
        f"Первой открывают: {first}.",
    ]


def joined(blocks: list[list[str]]) -> str:
    return "\n\n".join("\n".join(block) for block in blocks)


def game_text(r: Report, title: str, days: int, tz: tzinfo) -> str:
    head = [f"📈 {title} за {DAY_NAMES[days]}", NOTE]
    refused = f"Отказы: {named(r.refusals, REFUSALS)}."
    if not r.plays:
        return joined([head, ["Игр пока не было.", refused]])
    edits = [["До и после правки настроек", *(_edit(e, tz) for e in r.edits)]]
    return joined(
        [
            head,
            [f"Игр: {r.plays}, игроков: {r.players}", *_tries(r)],
            _money(r),
            ["Призы: выпало и по плану", *map(_prize, r.prizes)],
            *(edits if len(r.edits) > 1 else []),
            _gifts(r),
            _players(r),
            *([_hats(r.hats)] if r.hats else []),
            [f"Игры, где сработал лимит: {_limits(r.capped)}.", refused],
        ]
    )


def _origin(key: tuple[str | None, str | None], spins: int, stars: int) -> str:
    title, source = key
    name = (
        f"{title}, {ORIGINS.get(source or '', '')}" if title else GIFTED.get(source, "старые ключи")
    )
    return f"• {name}: ключей {spins}, выиграно {stars} ⭐"


def room_text(r: RoomReport, title: str, days: int) -> str:
    head = [f"📈 {title} за {DAY_NAMES[days]}", NOTE]
    refused = f"Отказы: {named(r.refusals, REFUSALS)}."
    if not r.spins:
        return joined([head, ["Прокруток пока не было.", refused]])
    origins = sorted(r.origins.items(), key=lambda item: -item[1][0])
    return joined(
        [
            head,
            [
                f"Прокруток: {r.spins}, игроков: {r.players}",
                f"С закрытыми крупными секторами: {r.limited}",
            ],
            [
                "Сколько даёт ключ",
                f"Факт: {number(r.stars / r.spins)} ⭐, план: {number(r.planned / r.spins)} ⭐.",
            ],
            [
                "Сектора: выпало и по плану",
                *(f"• {stars} ⭐: {n} (план {number(plan)})" for stars, n, plan in r.sectors),
            ],
            ["Откуда ключи", *(_origin(key, *found) for key, found in origins)],
            [*_visits(r.visits, r.spins), refused],
        ]
    )
