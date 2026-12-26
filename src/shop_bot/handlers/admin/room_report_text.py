"""The words of «📈 Отчёт» on the secret room (services/games/room_report.py)."""

from collections.abc import Mapping

from shop_bot.handlers.admin.game_ask import plural
from shop_bot.handlers.admin.game_report_text import (
    EARLY,
    apart,
    back_again,
    due_lines,
    judged,
    listed,
    number,
    odd_ones,
)
from shop_bot.handlers.admin.reels_common import percent
from shop_bot.services.games.plan import Due, Returned
from shop_bot.services.games.room_report import RoomFigures

ORIGINS = {
    "wheel": "колесо",
    "mines": "«Сапёр»",
    "reels": "«Барабаны»",
    "streak": "подарок за дни подряд",
    "opening": "старые ключи, до начала учёта",
    "admin": "подарок админа",
    "unknown": "неизвестно",
}


def spins_word(count: int) -> str:
    return f"{count} {plural(count, 'прокрутка', 'прокрутки', 'прокруток')}"


def named(sectors: Mapping[int, Due]) -> dict[str, Due]:
    return {f"{stars} ⭐" if stars else "пусто": due for stars, due in sectors.items()}


def main_text(found: RoomFigures, players: int) -> list[str]:
    if not found.spins:
        return ["Прокруток за этот период не было."]
    owed = f"{number(found.due)} ± {number(found.reach)} ⭐"
    if found.early:
        lines = [f"О ключе {EARLY}: дал {number(found.fact)} ⭐, должен {owed}."]
    else:
        lines = [f"Ключ даёт {number(found.fact)} ⭐, должен {owed}. {judged(found.odd)}"]
    if number(found.plan) != number(found.due):
        lines.append(
            f"По вашим секторам выходит {number(found.plan)} ⭐, но крупные закрыты для тех, "
            "кто мало покупал."
        )
    share = percent(found.limited / found.spins)
    people = f"{players} {plural(players, 'игрок', 'игрока', 'игроков')}"
    return [
        "\n".join([*lines, *odd_ones(named(found.sectors), "Секторы")]),
        f"{spins_word(found.spins)}, {people}, выиграли {found.stars} ⭐\n"
        f"Без крупных секторов: {found.limited} ({share})",
    ]


def sectors_text(found: RoomFigures) -> list[str]:
    if not found.spins:
        return ["Прокруток за этот период не было."]
    return [
        "\n".join(["Выпало и сколько ждали", *due_lines(named(found.sectors))]),
        "Ждали столько по секторам, открытым в каждой прокрутке. "
        "После ± то, что ещё объясняет случайность.",
    ]


def keys_text(
    origins: Mapping[str, int], players: int, back: tuple[Returned, Returned]
) -> list[str]:
    came = listed(origins, ORIGINS) or ["• ключей не тратили"]
    return [
        "\n".join(["Откуда потраченные ключи", *came]),
        "У ключа нет метки, поэтому считаем так: первым игрок тратит самый старый.",
        f"Игроков: {players}",
        back_again(*back),
    ]


def _half(name: str, found: RoomFigures) -> str:
    if not found.spins:
        return f"{name}: прокруток не было"
    said = EARLY if found.early else f"{number(found.fact)} ⭐"
    owed = f"{number(found.due)} ± {number(found.reach)} ⭐"
    return f"{name}: {spins_word(found.spins)}\n• ключ даёт: {said}, должен {owed}"


def compared(was: RoomFigures, now: RoomFigures) -> list[str]:
    lines = [_half("До", was), _half("После", now)]
    if was.early or now.early:
        return [*lines, f"Сравнивать {EARLY}."]
    return [*lines, apart(was.fact, now.fact, (was.reach**2 + now.reach**2) ** 0.5)]
