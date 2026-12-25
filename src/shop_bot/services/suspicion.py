"""Requests the server refused that an honest player hardly makes, told to the admins.

The server refuses them by itself; here they are only counted, in memory: a restart forgets them,
which is harmless. `report` is part of the background tick (services/jobs.py): one message for all
that is new, and the same player is not told about again for a day. A request with a bad signature
has no player that can be believed, so those are only counted."""

import time
from dataclasses import dataclass

from aiogram import Bot

from shop_bot.config import Settings
from shop_bot.keyboards.builder import cb
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import to_admins, who
from shop_bot.services.render import Rows

FOREIGN, UNSIGNED, TOO_FAST = "foreign", "unsigned", "too_fast"
NOBODY = 0  # the «player» of a request with a bad signature
# how many within WINDOW are worth a message: one tap too many is not
ENOUGH = {FOREIGN: 1, UNSIGNED: 5, TOO_FAST: 20}
WINDOW = 3600.0
QUIET = 24 * 3600.0
KEYS_MAX = 10_000
SHOWN = 10
WHAT = {
    FOREIGN: "прислал чужой номер запроса",
    UNSIGNED: "запросы с поддельной подписью Telegram",
    TOO_FAST: "играет или покупает чаще, чем разрешено",
}


@dataclass
class _Seen:
    first: float
    count: int = 0
    told: bool = False

    def over(self, now: float) -> bool:
        return now - self.first > (QUIET if self.told else WINDOW)


_seen: dict[tuple[str, int], _Seen] = {}


def record(kind: str, user_id: int = NOBODY) -> None:
    """Counts one refused request."""
    now = time.monotonic()
    seen = _seen.get((kind, user_id))
    if seen is None or seen.over(now):
        if len(_seen) >= KEYS_MAX:
            _seen.clear()
        seen = _seen[(kind, user_id)] = _Seen(first=now)
    seen.count += 1


def _take_new() -> list[tuple[str, int, int]]:
    """(kind, player, count) of what is worth telling now, marked as told; forgets the old."""
    now = time.monotonic()
    for key in [key for key, seen in _seen.items() if seen.over(now)]:
        del _seen[key]
    found = []
    for (kind, user_id), seen in _seen.items():
        if not seen.told and seen.count >= ENOUGH[kind]:
            seen.told, seen.first = True, now
            found.append((kind, user_id, seen.count))
    return found


async def report(uow: Uow, bot: Bot, config: Settings) -> bool:
    """Tells the admins what is new; False when there is nothing."""
    found = _take_new()
    if not found:
        return False
    lines: list[str] = []
    rows: Rows = []
    for kind, user_id, count in found[:SHOWN]:
        if user_id == NOBODY:
            lines.append(f"• {WHAT[kind]}: {count}")
            continue
        name = await who(uow, user_id)
        lines.append(f"• {name} {WHAT[kind]}: {count}")
        card = AdmCb(section="users", action="card", item_id=user_id).pack()
        rows.append([cb(f"👤 {name}", card)])
    if len(found) > SHOWN:
        lines.append(f"…и ещё {len(found) - SHOWN}")
    text = (
        "🕵️ Подозрительные запросы к играм\n\n" + "\n".join(lines) + "\n\n"
        "Сервер их уже отклонил, бот никого не заблокировал. "
        "О том же самом напомню не раньше чем через сутки."
    )
    return await to_admins(uow, bot, config, text, rows)


def reset() -> None:
    _seen.clear()
