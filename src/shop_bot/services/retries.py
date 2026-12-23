"""Messages of the background job that Telegram could not take now (passing.py): each is tried again
after growing waits, and lets those that never failed go first. Kept in memory: a restart starts
the tries over."""

from collections.abc import Iterable
from datetime import datetime, timedelta


class Retries:
    def __init__(self, *waits: timedelta) -> None:
        self.waits = waits  # after the first failure, the second…; the last one repeats
        self._failed: dict[int, tuple[int, datetime]] = {}  # failures so far, when the next try is

    def ready(self, keys: Iterable[int], now: datetime) -> list[int]:
        """The keys whose wait is over, in their order; those that failed before come last."""
        due = [key for key in keys if key not in self._failed or self._failed[key][1] <= now]
        return sorted(due, key=lambda key: key in self._failed)

    def failed(self, key: int, now: datetime) -> None:
        count = self._count(key)
        self._failed[key] = (count + 1, now + self.waits[min(count, len(self.waits) - 1)])

    def put_off(self, key: int, until: datetime) -> None:
        """Telegram itself said when: no failure is counted."""
        self._failed[key] = (self._count(key), until)

    def spent(self, key: int) -> bool:
        """It failed after every wait too: time to give up."""
        return self._count(key) > len(self.waits)

    def done(self, key: int) -> None:
        self._failed.pop(key, None)

    def waiting(self) -> int:
        return len(self._failed)

    def forget(self) -> None:
        self._failed.clear()

    def _count(self, key: int) -> int:
        return self._failed.get(key, (0, None))[0]
