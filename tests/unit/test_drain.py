"""Waiting for the background jobs ends even when it begins at the very moment they do."""

import asyncio
from types import ModuleType

import pytest

from shop_bot.services import translate
from shop_bot.services.repeat import runner


@pytest.mark.parametrize("jobs", [translate, runner])
async def test_a_job_that_has_just_ended_is_waited_for_once(jobs: ModuleType) -> None:
    """The job has ended, and the loop has not taken it off the list yet: `drain` must let it.
    When it does not, this test hangs: no timeout of asyncio stops a loop that never yields."""
    job = asyncio.create_task(asyncio.sleep(0))
    await job
    jobs._tasks.add(job)
    job.add_done_callback(jobs._tasks.discard)  # called at the loop's next turn
    await jobs.drain()
    assert not jobs._tasks
