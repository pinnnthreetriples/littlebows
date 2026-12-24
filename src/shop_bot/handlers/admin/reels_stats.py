"""«🎰 Барабаны → 📊 Статистика»: the report of services/games/reels/report.py in words."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.reels_common import amount_text, percent, reel_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.reel_stats import Returned
from shop_bot.services import admins
from shop_bot.services.games.reels.draw import EMPTY
from shop_bot.services.games.reels.report import DAYS, DRY, OTHER_DAYS, Drawn, Report, report
from shop_bot.services.render import Rendered, Rows

DAY_NAMES = {1: "сутки", 7: "7 дней", 30: "30 дней"}
SOURCES = {"bought": "Купленные", "free": "Бесплатные", "bonus": "Выигранные"}
SHUT = {"cap": "лимит игрока", "fund": "мало запаса", "archive": "мало видео в архиве"}
REFUSALS = {
    "no_tries": "нет билетов",
    "no_stars": "не хватило звёзд",
    "price_changed": "сменилась цена",
    "nothing_to_win": "нечего выиграть",
    "reels_off": "барабаны закрыты",
    "gears_gone": "шестерёнки уже использованы",
    "refused": "другой отказ",
    "failed": "ошибка сервера",
}


def _named(found: dict[str, int], names: dict[str, str]) -> str:
    listed = sorted(found.items(), key=lambda item: -item[1])
    return ", ".join(f"{names.get(name, name)} {count}" for name, count in listed) or "нет"


def _tries(r: Report) -> list[str]:
    lines = []
    for source, name in SOURCES.items():
        tries = r.tries.get(source)
        if tries is not None:
            won = percent(tries.hits / tries.spins)
            gave = f"{tries.stars} ⭐ и {tries.videos} видео"
            lines.append(f"• {name}: {tries.spins}, с выигрышем {won}, дали {gave}")
    return lines


def _money(r: Report) -> list[str]:
    fact = "ещё не посчитать" if r.rate is None else percent(r.rate)
    plan = "нет" if r.plan is None else percent(r.plan)
    return [
        "Отдача купленных билетов",
        f"Заплачено {r.cost} ⭐, выиграно на {r.worth:.0f} ⭐ (видео по цене ключа).",
        f"Факт: {fact}, план: {plan}.",
    ]


def _prize(drawn: Drawn) -> str:
    return f"• {amount_text(drawn.kind, drawn.amount)}: {drawn.count} (план {drawn.expected:.1f})"


def _back(name: str, found: Returned) -> str:
    if not found.players:
        return f"{name}: рано судить"
    share = percent(found.came / found.players)
    return f"{name}: {found.came} из {found.players} ({share})"


def _players(r: Report) -> list[str]:
    longest, had, stopped = r.dry
    players, before, after = r.other_games
    lines = [
        "Игроки",
        f"Самая длинная серия без выигрыша: {longest}. Серия от {DRY} была у {had}, "
        f"после неё ушли {stopped}.",
        _back("Вернулись на следующие сутки", r.next_day),
        _back("Вернулись за неделю", r.week),
    ]
    if players:
        lines.append(
            f"Другие игры на игрока за {OTHER_DAYS} дней: до «Барабанов» {before / players:.1f}, "
            f"после {after / players:.1f}."
        )
    return lines


def _gifts(r: Report) -> list[str]:
    given, used, stars = r.chests
    coupons, coupons_used = r.coupons
    v = r.videos
    return [
        "Видео и скидки",
        f"Видео: забрали {v.kept}, продали {v.sold}, сгорело {v.burned}, "
        f"ушло в чат без выбора {v.late}.",
        f"Скидка с сундуками: {given}, купили по ней {used}, на {stars} ⭐.",
        f"Купоны: {coupons}, использовали {coupons_used}.",
    ]


def text_of(r: Report, days: int) -> str:
    head = [f"📊 Барабаны за {DAY_NAMES[days]}", "Прокрутки админов не считаются."]
    other = [
        f"Прокрутки с закрытым призом: {_named(r.shut, SHUT)}.",
        f"Отказы: {_named(r.refusals, REFUSALS)}.",
    ]
    if not r.spins:
        return "\n".join([*head, "", "Прокруток пока не было.", other[1]])
    blocks = [
        head,
        [f"Прокруток: {r.spins}, игроков: {r.players}", *_tries(r)],
        _money(r),
        ["Призы: выпало и по плану", *map(_prize, sorted(r.prizes, key=_order))],
        _gifts(r),
        _players(r),
        other,
    ]
    return "\n\n".join("\n".join(block) for block in blocks)


def _order(drawn: Drawn) -> tuple[bool, str, int]:
    return drawn.kind != EMPTY, drawn.kind, drawn.amount


async def stats_panel(ctx: Ctx, data: AdmCb) -> Rendered:
    days = int(data.value) if data.value.isdigit() and int(data.value) in DAYS else 7
    own = await admins.own(ctx.uow, ctx.config)
    found = await report(ctx.uow, days, datetime.now(UTC), ctx.config.tz, own)
    periods = [
        cb(f"{'✅ ' if one == days else ''}{DAY_NAMES[one]}", reel_cb("stats", value=str(one)))
        for one in DAYS
    ]
    rows: Rows = [periods, [cb("⬅️ К барабанам", reel_cb("list"))]]
    return panel(text_of(found, days), rows)
