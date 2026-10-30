"""Progress numbers of a copier task: pace, time left, the bar and Russian durations."""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

from shop_bot.services.copier.config import SAFETY_PRESETS

SAMPLES_NEEDED = 3  # measured posts before the measured pace replaces the preset's average
SMOOTHING = 0.3  # weight of the newest sample in the moving average
BAR_WIDTH = 10


def fallback_pace(preset: str) -> float:
    """Average seconds per post taken from the preset: the mean delay plus the batch pauses."""
    pace = SAFETY_PRESETS.get(preset, SAFETY_PRESETS["safe"])
    delay = (pace.delay_min + pace.delay_max) / 2
    pause = (pace.batch_pause_min + pace.batch_pause_max) / 2 / pace.batch_size
    return delay + pause


class PaceTracker:
    """Smoothed seconds per copied post, measured on this run only."""

    def __init__(self) -> None:
        self.samples = 0
        self._value = 0.0
        self._posts = 0
        self._at: float | None = None

    def tick(self, posts: int, now: float) -> None:
        """`posts` is how many posts this run has handled so far, `now` a monotonic clock."""
        if self._at is None:
            self._at, self._posts = now, posts  # the first call only sets the starting point
            return
        if posts <= self._posts:
            return  # progress inside one post (an album sent item by item) is not a sample
        sample = (now - self._at) / (posts - self._posts)
        self._at, self._posts = now, posts
        mixed = SMOOTHING * sample + (1 - SMOOTHING) * self._value
        self._value = mixed if self.samples else sample
        self.samples += 1

    @property
    def pace(self) -> float | None:
        """None until there are enough samples: the screen then falls back to the preset."""
        return self._value if self.samples >= SAMPLES_NEEDED else None


def task_pace(task: Any) -> float:
    return task.pace_seconds or fallback_pace(task.preset)


def task_eta(task: Any) -> float | None:
    """Seconds left for a task; None when its total is not known yet."""
    if task.total_count is None:
        return None
    return max(task.total_count - task.done_posts, 0) * task_pace(task)


def wait_estimate(ahead: Sequence[Any]) -> float | None:
    """How long a queued task waits: what is left of the running job plus whole jobs ahead.

    A task that has not started has no counted total yet, so its `limit_count` stands in; with
    neither the wait is unknown and None is returned."""
    wait = 0.0
    for task in ahead:
        if task.status == "running":
            eta = task_eta(task)
        else:
            posts = task.total_count if task.total_count is not None else task.limit_count
            eta = None if posts is None else posts * fallback_pace(task.preset)
        if eta is None:
            return None
        wait += eta
    return wait


def progress_bar(done: int, total: int, width: int = BAR_WIDTH) -> str:
    share = 0.0 if total <= 0 else min(max(done / total, 0.0), 1.0)
    filled = round(share * width)
    return f"{'▰' * filled}{'▱' * (width - filled)} {round(share * 100)}%"


def format_duration(seconds: float) -> str:
    """«45 сек», «3 мин», «1 ч 20 мин»: rounded up so that the time never reads as zero early."""
    seconds = max(math.ceil(seconds), 0)
    if seconds < 60:
        return f"{seconds} сек"
    minutes = math.ceil(seconds / 60)
    if minutes < 60:
        return f"{minutes} мин"
    hours, minutes = divmod(minutes, 60)
    return f"{hours} ч {minutes} мин" if minutes else f"{hours} ч"
