"""Per-user limits against flooding, kept in memory: a restart resets them, which is harmless."""

import time

from shop_bot.services import suspicion
from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t

COOLDOWN_SECONDS = 3.0
# The Mini App's page hardly ever asks its API too often, so many such requests are told to the admins
# (services/suspicion.py). Not these: a quick row of spins is sent again by the page itself.
PAGE_REPEATS = frozenset({"web_reels"})
TOO_OFTEN = mark("Слишком часто. Подожди пару секунд и нажми ещё раз.")

_last_call: dict[tuple[str, int], float] = {}
_failures: dict[tuple[str, int], tuple[int, float]] = {}


class TooOften(Notice):
    """The same action again before its pause is over."""


def cooldown(action: str, user_id: int, seconds: float | None = None) -> None:
    """Raises TooOften when the same user repeats `action` within `seconds` (COOLDOWN_SECONDS
    when None)."""
    pause = COOLDOWN_SECONDS if seconds is None else seconds
    now = time.monotonic()
    last = _last_call.get((action, user_id))
    if last is not None and now - last < pause:
        if action.startswith("web_") and action not in PAGE_REPEATS:
            suspicion.record(suspicion.TOO_FAST, user_id)
        raise TooOften(t(TOO_OFTEN))
    _last_call[(action, user_id)] = now


def locked_for(action: str, user_id: int, max_failures: int, lock_seconds: float) -> float:
    """Seconds left of the lock after `max_failures` failures; 0 when not locked.
    Failures are forgotten `lock_seconds` after the last one."""
    count, last = _failures.get((action, user_id), (0, 0.0))
    left = last + lock_seconds - time.monotonic()
    if left <= 0:
        _failures.pop((action, user_id), None)
        return 0.0
    return left if count >= max_failures else 0.0


def failed(action: str, user_id: int) -> None:
    count, _last = _failures.get((action, user_id), (0, 0.0))
    _failures[(action, user_id)] = (count + 1, time.monotonic())


def reset() -> None:
    _last_call.clear()
    _failures.clear()
