"""Per-user limits against flooding, kept in memory: a restart resets them, which is harmless."""

import time

from shop_bot.services.errors import Notice
from shop_bot.services.i18n import mark, t

COOLDOWN_SECONDS = 3.0
TOO_OFTEN = mark("Слишком часто. Подожди пару секунд и нажми ещё раз.")

_last_call: dict[tuple[str, int], float] = {}
_failures: dict[tuple[str, int], tuple[int, float]] = {}


def cooldown(action: str, user_id: int, seconds: float | None = None) -> None:
    """Raises Notice when the same user repeats `action` within `seconds` (COOLDOWN_SECONDS
    when None)."""
    pause = COOLDOWN_SECONDS if seconds is None else seconds
    now = time.monotonic()
    last = _last_call.get((action, user_id))
    if last is not None and now - last < pause:
        raise Notice(t(TOO_OFTEN))
    _last_call[(action, user_id)] = now


def locked_for(action: str, user_id: int, max_failures: int, lock_seconds: float) -> float:
    """Seconds left of the lock after `max_failures` failures in a row; 0 when not locked.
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


def succeeded(action: str, user_id: int) -> None:
    _failures.pop((action, user_id), None)


def reset() -> None:
    _last_call.clear()
    _failures.clear()
