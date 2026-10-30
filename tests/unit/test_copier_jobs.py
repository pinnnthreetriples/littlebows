import asyncio
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.copier import CopierTask
from shop_bot.repos.copier import CopierRepo
from shop_bot.services.copier import job, saver
from shop_bot.services.copier import queue as queue_mod
from shop_bot.services.copier.access import AccessError, Writer
from shop_bot.services.copier.job import run_task
from shop_bot.services.copier.queue import (
    CANCEL_EVENTS,
    CopierQueue,
    resume_unfinished,
    start_copier,
)
from shop_bot.services.copier.report import send_job_report
from tests.unit.copier_job_fakes import USER, FakeBot, FakePool, FakeReader


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token="1:test", tg_api_id=1, tg_api_hash="hash")  # noqa: S106


@pytest.fixture(autouse=True)
def clean_events() -> None:
    CANCEL_EVENTS.clear()


# --- queue -----------------------------------------------------------------------------------


def test_queue_is_fifo_with_positions_counting_the_running_job() -> None:
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    assert queue.enqueue(1) == 0  # idle: starts right away
    queue.current = 1  # what the worker does when it picks task 1
    queue._waiting.clear()
    assert queue.enqueue(2) == 2
    assert queue.enqueue(3) == 3
    assert queue.position(1) == 0
    assert queue.position(99) is None
    queue.cancel(2)
    assert queue.position(2) is None
    assert queue.position(3) == 2
    queue.cancel(1)  # the running one: just signals the job
    assert CANCEL_EVENTS[1].is_set()


async def test_worker_runs_one_job_at_a_time_in_order(
    config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    order: list[str] = []
    running = 0

    async def fake_run(task_id: int, *_: Any, **__: Any) -> None:
        nonlocal running
        running += 1
        assert running == 1
        order.append(f"start{task_id}")
        await asyncio.sleep(0.01)
        order.append(f"end{task_id}")
        running -= 1

    monkeypatch.setattr(queue_mod.job, "run_task", fake_run)
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    queue.start(config, MagicMock(), MagicMock())
    for task_id in (1, 2, 3):
        queue.enqueue(task_id)
    for _ in range(100):
        if len(order) == 6:
            break
        await asyncio.sleep(0.01)
    await queue.stop()
    assert order == ["start1", "end1", "start2", "end2", "start3", "end3"]


# --- persistence -----------------------------------------------------------------------------


async def make_task(sessionmaker: async_sessionmaker, **fields: Any) -> int:
    values: dict[str, Any] = {
        "user_id": USER,
        "source": "@src_channel",
        "target": "@dst_channel",
        "status": "pending",
    }
    values.update(fields)
    async with sessionmaker() as session:
        task = CopierTask(**values)
        session.add(task)
        await session.commit()
        return task.id


async def load(sessionmaker: async_sessionmaker, task_id: int) -> CopierTask:
    async with sessionmaker() as session:
        task = await session.get(CopierTask, task_id)
        assert task is not None
        return task


async def test_progress_does_not_overwrite_a_cancelled_task(
    sessionmaker: async_sessionmaker,
) -> None:
    task_id = await make_task(sessionmaker, status="running")
    updater = saver.progress_updater(
        sessionmaker, job.JobParams.from_row(await load(sessionmaker, task_id))
    )
    async with sessionmaker() as session:
        await CopierRepo(session).finish(
            task_id, "cancelled", error_message="Отменено пользователем"
        )
        await session.commit()

    await updater(5, 1, 2, 77)

    task = await load(sessionmaker, task_id)
    assert task.status == "cancelled"
    assert (task.copied_count, task.failed_count, task.skipped_count, task.last_source_id) == (
        5,
        1,
        2,
        77,
    )


async def test_finish_does_not_override_cancelled(sessionmaker: async_sessionmaker) -> None:
    task_id = await make_task(sessionmaker, status="cancelled")
    await job.finish_job(
        sessionmaker, task_id, "completed", {"copied": 3, "failed": 0, "skipped": 0}
    )
    assert (await load(sessionmaker, task_id)).status == "cancelled"


async def test_progress_moves_pending_to_running_and_saves_resume_point(
    sessionmaker: async_sessionmaker,
) -> None:
    task_id = await make_task(sessionmaker)
    await saver.progress_updater(
        sessionmaker, job.JobParams.from_row(await load(sessionmaker, task_id))
    )(1, 0, 0, 9)
    task = await load(sessionmaker, task_id)
    assert (task.status, task.last_source_id) == ("running", 9)


# --- running and resuming --------------------------------------------------------------------


class FakeCopier:
    instances: list["FakeCopier"] = []
    outcome: BaseException | None = None

    def __init__(self, **kwargs: Any) -> None:
        self.kwargs = kwargs
        self.cfg = kwargs["cfg"]
        FakeCopier.instances.append(self)

    async def run(self) -> dict[str, Any]:
        if self.cfg.clear_mode != "none":
            await self.kwargs["boundary_cb"](40)
        await self.kwargs["progress_cb"](3, 1, 2, 77)
        if FakeCopier.outcome is not None:
            raise FakeCopier.outcome
        return {
            "copied": 3,
            "failed": 1,
            "skipped": 2,
            "seen": 6,
            "cleared": 4,
            "emoji_stripped": 2,
        }


@pytest.fixture
def fake_engine(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    FakeCopier.instances = []
    FakeCopier.outcome = None
    monkeypatch.setattr(job, "ChannelCopier", FakeCopier)
    pre = AsyncMock(
        return_value=Writer("user", SimpleNamespace(name="writer"), "target", "@copier_acc")
    )
    monkeypatch.setattr(job, "preflight", pre)
    return pre


async def test_restart_resumes_a_running_task_with_its_saved_params(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    task_id = await make_task(
        sessionmaker,
        status="running",
        limit_count=None,
        media_filter="photo",
        preset="fast",
        clear_mode="selective",
        filter_data={"date_ranges": [], "post_ids": [45]},
        writer_kind="user",
        last_source_id=50,
        delete_before_id=48,
        copied_count=10,
        failed_count=1,
        skipped_count=4,
        emoji_stripped=3,
    )
    finished = await make_task(sessionmaker, status="completed")  # must not come back
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]

    assert await resume_unfinished(sessionmaker, queue) == 1
    assert queue.position(task_id) == 0
    assert queue.position(finished) is None

    bot = FakeBot()
    pool = FakePool(FakeReader())
    await run_task(task_id, config, sessionmaker, bot, CANCEL_EVENTS[task_id], pool, resumed=True)  # type: ignore[arg-type]

    cfg = FakeCopier.instances[0].cfg
    assert (cfg.resume_after_id, cfg.delete_before_id) == (50, 48)
    assert (cfg.media, cfg.preset, cfg.clear_mode) == ("photo", "fast", "selective")
    assert cfg.deletion_filter is not None
    assert cfg.deletion_filter.post_ids == {45}
    assert cfg.target == "target"
    task = await load(sessionmaker, task_id)
    # Counters add up across runs: 10 + 3 copied, 1 + 1 failed, 4 + 2 skipped, 3 + 2 emoji.
    assert (task.status, task.copied_count, task.failed_count, task.skipped_count) == (
        "completed",
        13,
        2,
        6,
    )
    assert (task.emoji_stripped, task.last_source_id, task.delete_before_id) == (5, 77, 40)
    texts = [text for _, text in bot.sent]
    assert "возобновлено (с поста №50)" in texts[0]
    assert "Постов без премиум-эмодзи: <b>5</b>" in texts[1]
    assert "@copier_acc" in texts[1]


async def test_job_start_rechecks_access_and_fails_when_refused(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    fake_engine.side_effect = AccessError("Вы больше не администратор канала.")
    task_id = await make_task(sessionmaker)
    bot = FakeBot()
    await run_task(task_id, config, sessionmaker, bot, asyncio.Event(), FakePool(FakeReader()))  # type: ignore[arg-type]
    task = await load(sessionmaker, task_id)
    assert task.status == "failed"
    assert "больше не администратор" in (task.error_message or "")
    assert FakeCopier.instances == []
    assert "больше не администратор" in bot.sent[0][1]
    assert fake_engine.call_args.args[2] == USER


async def test_stop_while_running_ends_as_cancelled(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    FakeCopier.outcome = asyncio.CancelledError()
    task_id = await make_task(sessionmaker)
    event = asyncio.Event()
    event.set()
    await run_task(task_id, config, sessionmaker, FakeBot(), event, FakePool(FakeReader()))  # type: ignore[arg-type]
    assert (await load(sessionmaker, task_id)).status == "cancelled"


async def test_shutdown_leaves_the_task_running_for_the_next_start(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    FakeCopier.outcome = asyncio.CancelledError()  # cancelled, but not by the stop button
    task_id = await make_task(sessionmaker)
    with pytest.raises(asyncio.CancelledError):
        await run_task(
            task_id, config, sessionmaker, FakeBot(), asyncio.Event(), FakePool(FakeReader())
        )  # type: ignore[arg-type]
    task = await load(sessionmaker, task_id)
    assert (task.status, task.last_source_id) == ("running", 77)


async def test_start_without_credentials_fails_leftover_tasks(
    config: Settings, sessionmaker: async_sessionmaker
) -> None:
    config.tg_api_hash = None
    task_id = await make_task(sessionmaker, status="running")
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    await start_copier(config, sessionmaker, MagicMock(), queue)
    assert (await load(sessionmaker, task_id)).status == "failed"
    assert queue._worker is None


async def test_report_names_the_publisher_and_stripped_emoji() -> None:
    bot = FakeBot()
    result = {"copied": 5, "failed": 0, "skipped": 1, "cleared": 0, "emoji_stripped": 0}
    await send_job_report(bot, 1, "s", "t", result, writer_label="бот")  # type: ignore[arg-type]
    assert "Опубликовал: <b>бот</b>" in bot.sent[0][1]
    assert "премиум-эмодзи" not in bot.sent[0][1]
