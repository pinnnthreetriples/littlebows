from __future__ import annotations

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker
from telethon.errors import RPCError

from shop_bot.db.migrate import upgrade
from shop_bot.db.models.copier import CopierTask
from shop_bot.repos.copier import CopierRepo
from shop_bot.services.copier import saver
from shop_bot.services.copier.job import JobParams
from shop_bot.services.copier.queue import CANCEL_EVENTS, CopierQueue
from shop_bot.services.copier.saver import RunProgress
from tests.unit.copier_fakes import FakeClient, make, msg
from tests.unit.copier_job_fakes import USER, FakePool, FakeReader
from tests.unit.test_migrations import _migrate

ALBUM = {5: 9, 6: 9, 7: 9}


def channel(count: int, albums: dict[int, int] | None = None) -> FakeClient:
    return FakeClient([msg(i, grouped_id=(albums or {}).get(i)) for i in range(1, count + 1)])


async def total_of(reader: FakeClient, **cfg: Any) -> tuple[int | None, dict[str, Any]]:
    seen: list[int] = []

    async def total_cb(total: int) -> None:
        seen.append(total)

    copier = make(reader, FakeClient(), **cfg)
    copier.total_cb = total_cb
    result = await copier.run()
    return (seen[0] if seen else None), result


async def test_total_with_a_limit_is_exact_and_counts_an_album_as_one_post() -> None:
    reader = channel(8, ALBUM)  # posts: 1 2 3 4, album 5-7, 8
    assert (await total_of(reader, limit=3))[0] == 3
    assert (await total_of(reader, limit=5))[0] == 5
    assert (await total_of(reader, limit=50))[0] == 6  # fewer posts than the limit
    total, result = await total_of(reader, limit=3)
    # The latest three posts are 4, the three-item album and 8: five messages, three posts.
    assert total == 3 and result["copied"] == 5


async def test_total_with_a_limit_skips_service_messages() -> None:
    reader = FakeClient([msg(1), msg(2, action=object()), msg(3), msg(4, action=object())])
    assert (await total_of(reader, limit=5))[0] == 2


async def test_total_without_a_limit_is_estimated_from_one_request() -> None:
    reader = channel(40)
    total, _ = await total_of(reader)
    assert total == 40
    assert reader.iter_calls == 1  # only the copy itself reads the history, counting did not


async def test_total_on_resume_counts_only_what_is_above_the_resume_point() -> None:
    assert (await total_of(channel(40), resume_after_id=30))[0] == 10
    assert (await total_of(channel(40), resume_after_id=40))[0] == 0
    # With a limit the count is exact from the resume point.
    assert (await total_of(channel(40), resume_after_id=30, limit=4))[0] == 4
    assert (await total_of(channel(40), resume_after_id=38, limit=4))[0] == 2


async def test_total_is_skipped_when_telegram_does_not_answer() -> None:
    reader = channel(3)

    async def broken(*_a: Any, **_k: Any) -> Any:
        raise RPCError(request=None, message="BOOM")

    reader.get_messages = broken  # type: ignore[method-assign]
    total, result = await total_of(reader)
    assert total is None and result["copied"] == 3


async def test_engine_counts_posts_with_albums_as_one() -> None:
    copier = make(channel(8, ALBUM), FakeClient())
    saved: list[int] = []

    async def progress(*_a: Any) -> None:
        saved.append(copier.posts)

    copier.progress_cb = progress
    await copier.run()
    assert copier.posts == 6  # 1 2 3 4, the album, 8
    assert saved[-1] == 6 and saved == sorted(saved)


# --- persistence -----------------------------------------------------------------------------


async def stored(sessionmaker: async_sessionmaker, **fields: Any) -> int:
    async with sessionmaker() as session:
        task = CopierTask(user_id=USER, source="@a", target="@b", status="running", **fields)
        session.add(task)
        await session.commit()
        return task.id


async def load(sessionmaker: async_sessionmaker, task_id: int) -> CopierTask:
    async with sessionmaker() as session:
        task = await session.get(CopierTask, task_id)
        assert task is not None
        return task


async def test_total_is_saved_and_a_resumed_run_adds_the_posts_already_done(
    sessionmaker: async_sessionmaker,
) -> None:
    task_id = await stored(sessionmaker, done_posts=30)
    params = JobParams.from_row(await load(sessionmaker, task_id))
    await saver.total_saver(sessionmaker, params, RunProgress())(20)
    assert (await load(sessionmaker, task_id)).total_count == 50


async def test_progress_saves_posts_done_and_pace(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    task_id = await stored(sessionmaker, done_posts=30, total_count=80)
    params = JobParams.from_row(await load(sessionmaker, task_id))
    run = RunProgress(copier=SimpleNamespace(posts=0))
    updater = saver.progress_updater(sessionmaker, params, run)
    clock = iter([100.0, 102.0, 104.0, 106.0])
    monkeypatch.setattr(saver, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    await saver.total_saver(sessionmaker, params, run)(50)  # the starting point, t=100
    for posts in (1, 2, 3):
        run.copier.posts = posts
        await updater(posts, 0, 0, posts)
    task = await load(sessionmaker, task_id)
    assert (task.done_posts, task.copied_count, task.total_count) == (33, 3, 80)
    assert task.pace_seconds == pytest.approx(2.0)


async def test_pace_stays_empty_before_enough_samples(sessionmaker: async_sessionmaker) -> None:
    task_id = await stored(sessionmaker)
    params = JobParams.from_row(await load(sessionmaker, task_id))
    run = RunProgress(copier=SimpleNamespace(posts=1))
    await saver.progress_updater(sessionmaker, params, run)(1, 0, 0, 1)
    task = await load(sessionmaker, task_id)
    assert (task.done_posts, task.pace_seconds) == (1, None)


async def test_repo_returns_tasks_in_the_asked_order(sessionmaker: async_sessionmaker) -> None:
    ids = [await stored(sessionmaker) for _ in range(3)]
    async with sessionmaker() as session:
        repo = CopierRepo(session)
        assert [t.id for t in await repo.get_many([ids[2], ids[0], 999])] == [ids[2], ids[0]]
        assert await repo.get_many([]) == []


def test_queue_tells_what_runs_before_a_task() -> None:
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    CANCEL_EVENTS.clear()
    queue.current = 1
    for task_id in (2, 3, 4):
        queue.enqueue(task_id)
    assert queue.ahead(2) == [1]
    assert queue.ahead(4) == [1, 2, 3]
    assert queue.ahead(1) == [] and queue.ahead(99) == []
    queue.current = None
    assert queue.ahead(3) == [2]


# --- migration -------------------------------------------------------------------------------


async def test_migration_adds_progress_columns_and_keeps_old_tasks(tmp_path: Path) -> None:
    db = tmp_path / "prod.db"
    url = f"sqlite+aiosqlite:///{db}"
    await asyncio.to_thread(_migrate, url, "a8c3e5f1b724")
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO users (id, first_name, balance_cents, ref_earned_cents, blocked,"
            " debt_cents, created_at) VALUES (5, 'u', 0, 0, 0, 0, '2026-01-01 00:00:00')"
        )
        conn.execute(
            "INSERT INTO copier_tasks (user_id, source, target, status, copied_count,"
            " failed_count, skipped_count, created_at)"
            " VALUES (5, '@a', '@b', 'completed', 7, 0, 0, '2026-01-01')"
        )
    await upgrade(url)
    with closing(sqlite3.connect(db)) as conn:
        row = conn.execute(
            "SELECT copied_count, total_count, done_posts, pace_seconds FROM copier_tasks"
        ).fetchone()
    assert row == (7, None, 0, None)
