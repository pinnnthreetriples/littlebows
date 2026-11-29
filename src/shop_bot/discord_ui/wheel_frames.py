"""The wheel as text: the sectors one under another, a pointer that runs round and slows down."""

from collections.abc import Sequence

from shop_bot.services.i18n import mark, t

SPINNING = mark("🎡 Колесо крутится…")
# How many sectors the pointer passes between two frames, back from the stop: it slows down.
LAPS = (9, 5, 3, 2, 1, 0)
PAUSE = 0.7  # seconds between two frames (Discord allows about five edits in five seconds)
POINTER, WON, IDLE = "👉", "🏆", "▫️"


def sector_lines(names: Sequence[str], at: int, mark_: str = POINTER) -> str:
    """One line per sector in the wheel's order; the sector `at` carries `mark_` and is bold."""
    return "\n".join(
        f"{mark_} **{name}**" if index == at else f"{IDLE} {name}"
        for index, name in enumerate(names)
    )


def stops(count: int, target: int) -> list[int]:
    """The sectors the pointer shows, the last one is `target`."""
    return [(target - back) % count for back in LAPS]


def frames(names: Sequence[str], target: int) -> tuple[str, ...]:
    """The embed texts of the spin, ending on the sector `target`."""
    head = f"**{t(SPINNING)}**"
    return tuple(f"{head}\n\n{sector_lines(names, at)}" for at in stops(len(names), target))
