from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from shop_bot.services.copier.config import SAFETY_PRESETS
from shop_bot.services.copier.progress import (
    PaceTracker,
    fallback_pace,
    format_duration,
    progress_bar,
    task_eta,
    wait_estimate,
)


def task(**kw: Any) -> SimpleNamespace:
    base = {
        "status": "running",
        "preset": "safe",
        "total_count": 50,
        "done_posts": 0,
        "limit_count": None,
        "pace_seconds": None,
    }
    return SimpleNamespace(**{**base, **kw})


@pytest.mark.parametrize(
    ("done", "total", "expected"),
    [
        (0, 10, "▱▱▱▱▱▱▱▱▱▱ 0%"),
        (21, 50, "▰▰▰▰▱▱▱▱▱▱ 42%"),
        (10, 10, "▰▰▰▰▰▰▰▰▰▰ 100%"),
        (12, 10, "▰▰▰▰▰▰▰▰▰▰ 100%"),  # more done than counted never overflows the bar
        (3, 0, "▱▱▱▱▱▱▱▱▱▱ 0%"),
    ],
)
def test_progress_bar(done: int, total: int, expected: str) -> None:
    assert progress_bar(done, total) == expected


@pytest.mark.parametrize(
    ("seconds", "expected"),
    [
        (0, "0 сек"),
        (0.2, "1 сек"),
        (45, "45 сек"),
        (60, "1 мин"),
        (61, "2 мин"),
        (179, "3 мин"),
        (3599, "1 ч"),
        (3600, "1 ч"),
        (4800, "1 ч 20 мин"),
        (-5, "0 сек"),
    ],
)
def test_format_duration(seconds: float, expected: str) -> None:
    assert format_duration(seconds) == expected


def test_fallback_pace_is_mean_delay_plus_batch_pauses() -> None:
    safe = SAFETY_PRESETS["safe"]
    assert fallback_pace("safe") == pytest.approx(4.5 + 16.0 / safe.batch_size)
    assert fallback_pace("unknown") == fallback_pace("safe")
    assert fallback_pace("paranoid") > fallback_pace("safe") > fallback_pace("fast")


def test_pace_uses_the_preset_until_enough_samples_then_the_measured_one() -> None:
    tracker = PaceTracker()
    tracker.tick(0, 100.0)  # starting point
    for posts, now in ((1, 102.0), (2, 104.0)):
        tracker.tick(posts, now)
        assert tracker.pace is None  # two samples are not enough
    tracker.tick(3, 106.0)
    assert tracker.pace == pytest.approx(2.0)


def test_pace_is_smoothed_and_ignores_progress_inside_a_post() -> None:
    tracker = PaceTracker()
    tracker.tick(0, 0.0)
    for posts in (1, 2, 3):
        tracker.tick(posts, posts * 2.0)
    tracker.tick(3, 7.0)  # an album item sent separately: the post count did not move
    assert tracker.samples == 3
    tracker.tick(4, 12.0)  # a slow post (6 s) only pulls the average part of the way
    assert tracker.pace == pytest.approx(0.3 * 6.0 + 0.7 * 2.0)


def test_pace_averages_over_several_posts_between_calls() -> None:
    tracker = PaceTracker()
    tracker.tick(0, 0.0)
    tracker.tick(4, 8.0)  # four posts in 8 s: one sample of 2 s
    assert tracker._value == pytest.approx(2.0)


def test_eta_uses_measured_pace_then_falls_back_to_the_preset() -> None:
    assert task_eta(task(done_posts=20, pace_seconds=3.0)) == pytest.approx(90.0)
    assert task_eta(task(done_posts=20)) == pytest.approx(30 * fallback_pace("safe"))
    assert task_eta(task(done_posts=60, pace_seconds=3.0)) == 0
    assert task_eta(task(total_count=None)) is None


def test_wait_is_the_rest_of_the_running_job_plus_jobs_ahead() -> None:
    running = task(done_posts=40, pace_seconds=2.0)  # 10 posts left at 2 s
    queued = task(status="pending", total_count=None, limit_count=20, preset="fast")
    counted = task(status="pending", total_count=30, preset="safe")
    expected = 20.0 + 20 * fallback_pace("fast") + 30 * fallback_pace("safe")
    assert wait_estimate([running, queued, counted]) == pytest.approx(expected)
    assert wait_estimate([]) == 0


def test_wait_is_unknown_when_a_job_ahead_has_no_size() -> None:
    unsized = task(status="pending", total_count=None, limit_count=None)
    assert wait_estimate([task(), unsized]) is None
    assert wait_estimate([task(total_count=None)]) is None  # running, not counted yet
