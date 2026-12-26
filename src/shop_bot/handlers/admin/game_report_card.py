"""The picture over «📈 Отчёт»: what a bought try (a key of the secret room) gives back, what it
should, the plays with their change, and every prize next to how many were due. The numbers are
those of the text under it."""

from collections.abc import Iterable, Mapping
from datetime import datetime

from shop_bot.handlers.admin.game_report_text import EARLY, number, rate, times
from shop_bot.handlers.admin.reels_common import percent
from shop_bot.handlers.admin.stats_picture import Frame
from shop_bot.services.cards.model import Card, Line, Rank, Series, Tile, change, share, stack
from shop_bot.services.games.plan import Due
from shop_bot.services.games.play_report import Figures
from shop_bot.services.games.room_report import RoomFigures
from shop_bot.services.stats_days import count_by_day

SHOWN = 8  # prizes on the picture; all of them are under «Призы»


def _rank(title: str, names: Mapping[str, Due]) -> Rank:
    """The commonest ones first; what chance does not explain is rose."""
    most = max((max(due.came, due.due) for due in names.values()), default=0)
    shown = sorted(names.items(), key=lambda item: -item[1].due)[:SHOWN]
    lines = tuple(
        Line(
            name.replace(" ⭐", " Stars"),
            f"{due.came} / {times(due.due)}",
            due.came / most if most else 0.0,
            tone="rose" if due.odd(len(names)) else "gold",
        )
        for name, due in shown
    )
    return Rank(title, lines, note="выпало / ждали")


def _by_day(label: str, frame: Frame, moments: Iterable[datetime]) -> tuple[Series, ...]:
    if not frame.days:
        return ()
    values = count_by_day(moments, frame.days, frame.tz)
    return (Series(label, frame.days, values, str(sum(values)), "mint"),)


def play_card(
    frame: Frame,
    badge: str,
    found: Figures,
    before: Figures | None,
    names: Mapping[str, Due],
    moments: Iterable[datetime],
) -> Card:
    """`before`: the period before, None when there is nothing to compare with."""
    back = found.back
    early = back is None or back.early
    owed = "—" if back is None else rate(back.due)
    far = "" if back is None or back.reach is None else f" ±{percent(round(back.reach, 2))}"
    tiles = (
        Tile("Купленная попытка возвращает", EARLY if early else rate(back.fact)),
        Tile("Должна", f"{owed}{far}"),
        Tile("Игр", str(found.plays), change(found.plays, before.plays if before else None)),
        Tile("С призом", percent(round(share(found.wins, found.plays), 2))),
    )
    prizes = (_rank("Призы", names),) if names else ()
    return frame.card(badge, stack(tiles, *prizes, *_by_day("Игры по дням", frame, moments)))


def room_card(
    frame: Frame,
    badge: str,
    found: RoomFigures,
    before: RoomFigures | None,
    names: Mapping[str, Due],
    moments: Iterable[datetime],
) -> Card:
    tiles = (
        Tile("Ключ даёт, Stars", EARLY if found.early else number(found.fact)),
        Tile("Должен", f"{number(found.due)} ±{number(found.reach)}"),
        Tile("Прокруток", str(found.spins), change(found.spins, before.spins if before else None)),
        Tile("Выиграли", str(found.stars)),
    )
    sectors = (_rank("Секторы", names),) if names else ()
    days = _by_day("Прокрутки по дням", frame, moments)
    return frame.card(badge, stack(tiles, *sectors, *days))
