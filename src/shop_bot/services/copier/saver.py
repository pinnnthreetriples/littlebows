"""Callbacks the engine uses to save a running task's progress: counters, total and pace."""

from __future__ import annotations

import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from shop_bot.services.copier.progress import PaceTracker

if TYPE_CHECKING:
    from shop_bot.services.copier.job import JobParams


@dataclass
class RunProgress:
    """What the savers share with the running engine: its post counter and this run's pace."""

    tracker: PaceTracker = field(default_factory=PaceTracker)
    copier: Any = None

    @property
    def posts(self) -> int:
        return getattr(self.copier, "posts", 0)


def progress_updater(
    sessionmaker: Any, params: JobParams, run: RunProgress | None = None
) -> Callable[[int, int, int, int], Awaitable[None]]:
    run = run or RunProgress()

    async def updater(copied: int, failed: int, skipped: int, last_source_id: int) -> None:
        from shop_bot.repos.copier import CopierRepo

        run.tracker.tick(run.posts, time.monotonic())
        async with sessionmaker() as session:
            await CopierRepo(session).update_progress(
                params.task_id,
                params.copied + copied,
                params.failed + failed,
                params.skipped + skipped,
                last_source_id=last_source_id,
                done_posts=params.done_posts + run.posts,
                pace_seconds=run.tracker.pace,
            )
            await session.commit()

    return updater


def total_saver(
    sessionmaker: Any, params: JobParams, run: RunProgress
) -> Callable[[int], Awaitable[None]]:
    async def saver(run_total: int) -> None:
        from shop_bot.repos.copier import CopierRepo

        run.tracker.tick(0, time.monotonic())  # the pace is measured from the first post on
        async with sessionmaker() as session:
            # A resumed job counts only what is left, so earlier runs' posts are added back.
            await CopierRepo(session).set_total(params.task_id, params.done_posts + run_total)
            await session.commit()

    return saver
