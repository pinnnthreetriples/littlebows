"""The words of «📈 Отчёт» on the wheel and «Сапёр» (services/games/play_report.py), and those it
shares with the secret room's (room_report_text.py). The conclusion goes first, the numbers after."""

from collections import Counter
from collections.abc import Iterable, Mapping
from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import stamp
from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.reels_common import percent
from shop_bot.repos.play_stats import Videos
from shop_bot.services.admin_journal_words import SETTINGS
from shop_bot.services.games.edits import Change, Edit, Weight
from shop_bot.services.games.plan import DRY, Due, Returned
from shop_bot.services.games.play_report import ALL, Back, Figures, Gives, People, Side
from shop_bot.services.games.prize import videos_word

SOURCES = {"bought": "Купленные", "free": "Бесплатные", "bonus": "Выигранные"}
LIMITS = {
    "video_week": "лимит видео игрока за неделю",
    "bonus_day": "лимит попыток игрока за день",
    "budget": "недельный запас видео на всех",
}
REFUSALS = {
    "no_tries": "нет попыток",
    "no_stars": "не хватило звёзд",
    "no_keys": "нет ключей",
    "price_changed": "цена изменилась",
    "refused": "другой отказ",
    "failed": "ошибка сервера",
}
CHESTS = {"one": "взяли один или два", "all": "купили все", "sell": "продали", "late": "не выбрали"}
WHAT = {"prize": "бесплатные", "paid": "купленные"}
EARLY = "рано судить"
SOON = "Данные начнут копиться с первой игры после обновления бота."


def games_word(count: int) -> str:
    return f"{count} {plural(count, 'игра', 'игры', 'игр')}"


def number(value: float) -> str:
    """«12.3», «12»."""
    return f"{value:.1f}".removesuffix(".0")


def times(value: float) -> str:
    """How many times something was due: «4.2», «327»."""
    return number(value) if value < 10 else str(round(value))


def listed(found: Mapping[str, int], names: Mapping[str, str]) -> list[str]:
    """«• нет попыток: 12», the most frequent first."""
    return [f"• {names.get(k, k)}: {n}" for k, n in sorted(found.items(), key=lambda i: -i[1])]


def gives_text(gives: Gives) -> str:
    return videos_word(*gives).removeprefix("🎟 ")


def scope(began: datetime | None, tz: ZoneInfo) -> str:
    """What is not counted, on every screen of the report."""
    if began is None:
        return SOON
    return f"Считается с {stamp(began, tz)}, без игр админов."


def judged(odd: int) -> str:
    """The conclusion about a number and how far chance could take it."""
    if odd > 0:
        return "Это больше, чем объясняет случайность."
    if odd < 0:
        return "Это меньше, чем объясняет случайность."
    return "Разница в пределах случайности."


def rate(share: float | None) -> str:
    return "без конца" if share is None else percent(share)


def back_lines(back: Back | None) -> list[str]:
    if back is None:
        return ["Купленных игр не было, возврат считать не из чего."]
    if back.early:
        far = "" if back.reach is None else f": случай пока сдвигает его на ±{percent(back.reach)}"
        return [f"О возврате {EARLY}{far}.", f"По настройкам попытка возвращает {rate(back.plan)}."]
    owed = f"должна {rate(back.due)} ± {percent(back.reach or 0)}"
    lines = [f"Купленная попытка возвращает {rate(back.fact)} цены, {owed}. {judged(back.odd)}"]
    if rate(back.plan) != rate(back.due):
        lines.append(
            f"По вашим шансам выходит {rate(back.plan)}, остальное сделали поправка недели, "
            "первые попытки и нехватка видео."
        )
    return lines


def odd_ones(names: Mapping[str, Due], what: str = "Призы") -> list[str]:
    """The prizes whose number chance does not explain; how sure it is depends on how many of
    them are looked at."""
    if not names:
        return []
    if all(due.early for due in names.values()):
        return [f"{what}: {EARLY}."]
    found = {1: [], -1: []}
    for name, due in names.items():
        if odd := due.odd(len(names)):
            found[odd].append(f"{name} ({due.came}, ждали {times(due.due)})")
    words = {1: "Чаще, чем должны", -1: "Реже, чем должны"}
    lines = [f"⚠️ {words[odd]}: {', '.join(those)}." for odd, those in found.items() if those]
    return lines or [f"{what} выпадают так, как должны."]


def named(prizes: Mapping[Gives, Due]) -> dict[str, Due]:
    return {gives_text(gives): due for gives, due in prizes.items()}


def _side(name: str, side: Side) -> str:
    return f"• {name}: {side.plays}, с выигрышем {percent(side.wins / side.plays)}"


def main_text(found: Figures, players: int) -> list[str]:
    """The blocks of the first screen."""
    if not found.plays:
        return ["Игр за этот период не было."]
    people = f"{players} {plural(players, 'игрок', 'игрока', 'игроков')}"
    sides = [_side(SOURCES[source], side) for source, side in found.sides.items()]
    return [
        "\n".join([*back_lines(found.back), *odd_ones(named(found.prizes[ALL]))]),
        "\n".join([f"{games_word(found.plays)}, {people}", *sides]),
        "Видео считается по средней цене ключа. В «ДЕНЬГАХ» — звёзды, которые ключи дали на деле.",
    ]


def due_lines(names: Mapping[str, Due]) -> list[str]:
    """«⚠️ 5 видео: 12, ждали 5 ± 4.2»; a prize too rare to judge says so."""
    lines = []
    for name, due in names.items():
        mark = {1: "⚠️ чаще", -1: "⚠️ реже"}.get(due.odd(len(names)), "•")
        far = f", {EARLY}" if due.early else f" ± {times(due.reach(len(names)))}"
        lines.append(f"{mark} {name}: {due.came}, ждали {times(due.due)}{far}")
    return lines


def prizes_text(found: Figures, source: str) -> list[str]:
    prizes = found.prizes.get(source)
    if not prizes:
        return ["Таких игр за этот период не было."]
    return [
        "\n".join(["Выпало и сколько ждали", *due_lines(named(prizes))]),
        "Ждали столько по шансам каждой игры, вместе с лимитами и поправками. "
        "После ± то, что ещё объясняет случайность.",
    ]


def fate_text(
    videos: Videos,
    chests: tuple[dict[str, int], int],
    sales: tuple[int, int, int],
    coupons: tuple[int, int],
) -> str:
    ended, paid = chests
    waiting = f", ещё выбирают: {videos.waiting}" if videos.waiting else ""
    lines = [
        "Что стало с выигрышами",
        f"• Видео: забрали {videos.kept}, обменяли на ключ {videos.sold}, "
        f"ушло в чат без выбора {videos.late}{waiting}",
    ]
    if ended:
        ends = ", ".join(f"{CHESTS.get(k, k)} {n}" for k, n in ended.items())
        lines.append(f"• Три сундука: {ends}. Отдали попыток: {paid}")
    given, used, tries = sales
    if given:
        lines.append(
            f"• Скидка с сундуками: {given}, купили по ней {used}, отдали попыток: {tries}"
        )
    if coupons[0]:
        lines.append(f"• Купоны: {coupons[0]}, использовали {coupons[1]}")
    return "\n".join(lines)


def came_back(name: str, found: Returned) -> str:
    if not found.players:
        return f"• {name}: {EARLY}"
    return f"• {name}: {found.came} из {found.players} ({percent(found.came / found.players)})"


def back_again(next_day: Returned, week: Returned) -> str:
    return "\n".join(
        [
            "Новички игры за 30 дней",
            came_back("вернулись на следующие сутки", next_day),
            came_back("вернулись за неделю", week),
        ]
    )


def people_text(found: People) -> list[str]:
    longest, had, stopped = found.dry
    kinds = [f"• {name}: {found.players[key]}" for key, name in SOURCES.items()]
    return [
        "\n".join([f"Игроков: {found.players[ALL]}", *kinds]),
        "\n".join(
            [
                "Серии без приза",
                f"• самая длинная: {longest}",
                f"• от {DRY} подряд была у {had}, после неё ушли {stopped}",
            ]
        ),
        back_again(found.next_day, found.week),
    ]


def hats_text(stories: Mapping[str, int]) -> str:
    """Which hat of the field the players open first, as the field stands, and how many in all."""
    plays = sum(stories.values())
    if not plays:
        return "Шляпы: игра ещё не прислала, какие открывали."
    first: Counter[str] = Counter()
    for hats, count in stories.items():
        first[hats[0]] += count
    opened = sum(len(hats) * count for hats, count in stories.items()) / plays
    shares = [percent(round(first[str(n)] / plays, 2)) for n in range(9)]
    rows = [" · ".join(shares[n : n + 3]) for n in (0, 3, 6)]
    return "\n".join([f"Шляп открывают в среднем: {number(opened)}. С какой начинают:", *rows])


def refused_text(
    refusals: Mapping[str, int], limits: Mapping[str, int], unpaid: int, scripted: int
) -> list[str]:
    fired = listed(limits, LIMITS)
    if unpaid:
        fired.append(f"• в архиве не хватало видео на приз: {unpaid}")
    lines = [
        "\n".join(["Не дали сыграть", *(listed(refusals, REFUSALS) or ["• отказов не было"])]),
        "\n".join(["Игры с закрытыми призами", *(fired or ["• таких не было"])]),
    ]
    if scripted:
        lines.append(f"По сценарию новичка: {games_word(scripted)}, их исход задан заранее.")
    return lines


def _weight(value: Weight | None) -> str:
    return "нет" if value is None else f"{value.weight} ({percent(value.chance)})"


def change_line(change: Change) -> str:
    """«• 1 видео, купленные: вес 30 (12%) → 40 (15%)», «• Цена попытки: 25 ⭐ → 30 ⭐»."""
    if change.what == "sector":
        return f"• сектор {change.of} ⭐: вес {_weight(change.was)} → {_weight(change.now)}"
    if isinstance(change.of, tuple):
        name = f"{gives_text(change.of)}, {WHAT[change.what]}"
        return f"• {name}: вес {_weight(change.was)} → {_weight(change.now)}"
    if change.what == "key_stars":
        sides = [f"{number(value or 0)} ⭐" for value in (change.was, change.now)]
        return f"• Ключ в среднем даёт: {sides[0]} → {sides[1]}"
    label, show = SETTINGS.get(change.what, (change.what, None))
    sides = [show(str(v or "")) if show else str(v) for v in (change.was, change.now)]
    return f"• {label}: {sides[0]} → {sides[1]}"


def edit_head(edit: Edit, number_of: int, count: int, tz: ZoneInfo, found: Iterable[Change]) -> str:
    till = "" if edit.first == edit.last else f" – {stamp(edit.last, tz)}"
    return "\n".join(
        [
            f"Правка {number_of} из {count}, {stamp(edit.first, tz)}{till}",
            *map(change_line, found),
        ]
    )


def apart(was: float, now: float, reach: float) -> str:
    if abs(now - was) <= reach:
        return "Такую разницу может дать и случай."
    return "Случай такую разницу не объясняет."


def _half(name: str, found: Figures) -> str:
    if not found.plays:
        return f"{name}: игр не было"
    won = percent(found.wins / found.plays)
    lines = [f"{name}: {games_word(found.plays)}, с выигрышем {won}"]
    back = found.back
    if back is not None:
        said = EARLY if back.early else rate(back.fact)
        far = "" if back.reach is None else f" ± {percent(back.reach)}"
        lines.append(f"• попытка возвращает: {said}, должна {rate(back.due)}{far}")
    return "\n".join(lines)


def compared(was: Figures, now: Figures) -> list[str]:
    lines = [_half("До", was), _half("После", now)]
    a, b = was.back, now.back
    if a is None or b is None or a.early or b.early or a.fact is None or b.fact is None:
        return [*lines, f"Сравнивать возврат {EARLY}."]
    both = ((a.reach or 0) ** 2 + (b.reach or 0) ** 2) ** 0.5
    return [*lines, apart(a.fact, b.fact, both)]
