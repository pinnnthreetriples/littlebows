"""«🎰 Барабаны → 📊 Статистика»: the report of services/games/reels/report.py in words."""

from datetime import UTC, datetime

from shop_bot.handlers.admin.common import panel
from shop_bot.handlers.admin.reels_common import amount_text, percent, reel_cb
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import admins
from shop_bot.services.games.plan import DRY, PerSpin, Returned
from shop_bot.services.games.reels.draw import EMPTY
from shop_bot.services.games.reels.gears import ALL
from shop_bot.services.games.reels.report import (
    DAYS,
    OTHER_DAYS,
    Drawn,
    Report,
    report,
)
from shop_bot.services.render import Rendered, Rows

DAY_NAMES = {1: "сутки", 7: "7 дней", 30: "30 дней"}
SOURCES = {"bought": "Купленные", "free": "Бесплатные", "bonus": "Выигранные"}
SHORT = {"bought": "купл.", "free": "беспл.", "bonus": "выигр."}
SHUT = {
    "cap": "лимит игрока",
    "fund": "мало запаса",
    "archive": "мало видео в архиве",
    "coupon": "уже есть скидка",
}
REFUSALS = {
    "no_tries": "нет попыток",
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
            gave = f"{tries.stars} ⭐, {tries.videos} видео и {amount_text('tries', tries.tries)}"
            lines.append(f"• {name}: {tries.spins}, с выигрышем {won}, дали {gave}")
    return lines


def _money(r: Report) -> list[str]:
    return [
        "Один купленный прокрут в среднем (видео — по цене ключа)",
        f"Факт: {_spin(r.fact)}.",
        f"План: {_spin(r.plan)}.",
        "План — по весам: закрытые призы делают факт меньше, шестерёнки — больше.",
        f"Звёзд заплачено за прокруты: {r.cost}.",
    ]


def _spin(one: PerSpin | None) -> str:
    """«9.5 ⭐ и 0.12 попытки, возвращает 43.1% цены»."""
    if one is None:
        return "купленных прокрутов ещё не было"
    back = "возврат не посчитать" if one.rate is None else f"возвращает {percent(one.rate)} цены"
    return f"{one.worth:.1f} ⭐ и {one.tries:.2f} попытки, {back}"


def _prize(drawn: Drawn) -> str:
    """«• 5 ⭐: купл. 12 / 10.2, беспл. 3 / 3.1»."""
    by = [
        f"{SHORT[source]} {drawn.by[source][0]} / {drawn.by[source][1]:.1f}"
        for source in SHORT
        if source in drawn.by
    ]
    return f"• {amount_text(drawn.kind, drawn.amount)}: {', '.join(by)}"


def _gears(r: Report) -> list[str]:
    g = r.gears
    if not g.used:
        return [f"Шестерёнки: вылетали {g.offered}, ни разу не использованы."]
    return [
        f"Шестерёнки: вылетали {g.offered}, использовано {g.used}. Поймано в среднем "
        f"{g.caught / g.used:.1f} из {ALL}, все {ALL} — {g.full}. Добавили призов: {g.added}."
    ]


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
    given, used, tries = r.chests
    coupons, coupons_used = r.coupons
    v = r.videos
    return [
        "Видео и скидки",
        f"Видео: забрали {v.kept}, продали {v.sold}, сгорело {v.burned}, "
        f"ушло в чат без выбора {v.late}, отдали попыток за другие сундуки: {v.tries}.",
        f"Скидка с сундуками: {given}, купили по ней {used}, отдали попыток: {tries}.",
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
        ["Призы: выпало / по плану", *map(_prize, sorted(r.prizes, key=_order))],
        _gears(r),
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
