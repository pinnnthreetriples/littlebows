"""A launch costs money; a launch that did nothing gives it back, once."""

import asyncio
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.shop import BalanceOp, User
from shop_bot.repos.ledger import LedgerRow
from shop_bot.repos.uow import Uow
from shop_bot.services.copier.access import AccessError
from shop_bot.services.copier.billing import refund
from shop_bot.services.copier.job import finish_job, run_task
from shop_bot.services.copier.queue import (
    CANCEL_EVENTS,
    CopierQueue,
    resume_unfinished,
    start_copier,
)
from shop_bot.services.ledger import op_line
from tests.unit import test_copier_jobs as jobs
from tests.unit.copier_job_fakes import USER, FakeBot, FakePool, FakeReader

config, fake_engine = jobs.config, jobs.fake_engine
FakeCopier = jobs.FakeCopier
PRICE = 400


@pytest.fixture(autouse=True)
def clean_events() -> None:
    CANCEL_EVENTS.clear()


async def charged_task(sessionmaker: async_sessionmaker, **fields: Any) -> int:
    """A task as the start button leaves it: the user already paid PRICE (100 cents are left)."""
    async with sessionmaker() as session:
        uow = Uow(session)
        if await uow.users.get(USER) is None:
            session.add(User(id=USER, first_name="U"))
            await session.flush()
            await uow.users.add_balance(USER, 100, kind="other", note="start")
        await uow.users.add_balance(USER, PRICE, kind="other", note="top-up")
        await uow.users.add_balance(USER, -PRICE, kind="copier", note="задача")
        await uow.commit()
    return await jobs.make_task(sessionmaker, charged_cents=PRICE, **fields)


async def balance(sessionmaker: async_sessionmaker) -> int:
    async with sessionmaker() as session:
        user = await session.get(User, USER)
        assert user is not None
        return user.balance_cents


async def kinds(sessionmaker: async_sessionmaker) -> list[str]:
    async with sessionmaker() as session:
        stmt = select(BalanceOp.kind).where(BalanceOp.user_id == USER).order_by(BalanceOp.id)
        return list((await session.scalars(stmt)).all())


async def run(
    config: Settings,
    sessionmaker: async_sessionmaker,
    task_id: int,
    event: asyncio.Event | None = None,
    resumed: bool = False,
) -> FakeBot:
    bot = FakeBot()
    pool = FakePool(FakeReader())
    await run_task(
        task_id,
        config,
        sessionmaker,
        bot,  # type: ignore[arg-type]
        event or asyncio.Event(),
        pool,  # type: ignore[arg-type]
        resumed=resumed,
    )
    return bot


async def test_preflight_failure_gives_the_price_back(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    fake_engine.side_effect = AccessError("Вы больше не администратор канала.")
    task_id = await charged_task(sessionmaker)
    bot = await run(config, sessionmaker, task_id)
    task = await jobs.load(sessionmaker, task_id)
    assert (task.status, task.refunded_cents) == ("failed", PRICE)
    assert await balance(sessionmaker) == PRICE + 100
    assert (await kinds(sessionmaker))[-1] == "copier_refund"
    assert "💰 $4 возвращены на баланс" in bot.sent[0][1]


async def test_failure_before_anything_was_copied_refunds(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    fake_engine.side_effect = RuntimeError("boom")
    task_id = await charged_task(sessionmaker)
    bot = await run(config, sessionmaker, task_id)
    assert await balance(sessionmaker) == PRICE + 100
    assert "возвращены на баланс" in bot.sent[0][1]


async def test_failure_after_progress_keeps_the_money(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    FakeCopier.outcome = RuntimeError("flood")  # the fake copies 3 posts first
    task_id = await charged_task(sessionmaker)
    bot = await run(config, sessionmaker, task_id)
    task = await jobs.load(sessionmaker, task_id)
    assert (task.status, task.copied_count, task.refunded_cents) == ("failed", 3, 0)
    assert await balance(sessionmaker) == 100
    assert "возвращены" not in bot.sent[0][1]


async def test_completed_and_stopped_tasks_are_not_refunded(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    done = await charged_task(sessionmaker)
    await run(config, sessionmaker, done)
    FakeCopier.outcome = asyncio.CancelledError()
    stopped = await charged_task(sessionmaker, status="running")
    event = asyncio.Event()
    event.set()
    await run(config, sessionmaker, stopped, event=event)
    assert (await jobs.load(sessionmaker, done)).status == "completed"
    assert (await jobs.load(sessionmaker, stopped)).status == "cancelled"
    assert "copier_refund" not in await kinds(sessionmaker)


async def test_resumed_task_is_not_charged_again(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    task_id = await charged_task(sessionmaker, status="running", copied_count=5)
    before = await kinds(sessionmaker)
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    assert await resume_unfinished(sessionmaker, queue) == 1
    await run(config, sessionmaker, task_id, resumed=True)
    assert await kinds(sessionmaker) == before
    assert await balance(sessionmaker) == 100
    assert (await jobs.load(sessionmaker, task_id)).charged_cents == PRICE


async def test_refund_happens_once(sessionmaker: async_sessionmaker) -> None:
    task_id = await charged_task(sessionmaker, status="failed")
    assert await finish_job(sessionmaker, task_id, "failed", error="x") == PRICE
    assert await finish_job(sessionmaker, task_id, "failed", error="x") == 0
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await refund(uow, task_id) == 0
        await uow.commit()
    assert await balance(sessionmaker) == PRICE + 100
    assert (await kinds(sessionmaker)).count("copier_refund") == 1


async def test_a_free_task_has_nothing_to_refund(
    config: Settings, sessionmaker: async_sessionmaker, fake_engine: AsyncMock
) -> None:
    fake_engine.side_effect = AccessError("нет прав")
    task_id = await jobs.make_task(sessionmaker)  # charged_cents is 0: an admin or a free price
    bot = await run(config, sessionmaker, task_id)
    assert "возвращены" not in bot.sent[0][1]
    assert await kinds(sessionmaker) == []


async def test_server_without_credentials_refunds_leftover_tasks(
    config: Settings, sessionmaker: async_sessionmaker
) -> None:
    config.tg_api_hash = None
    task_id = await charged_task(sessionmaker, status="running")
    bot = FakeBot()
    queue = CopierQueue(pool=FakePool(FakeReader()))  # type: ignore[arg-type]
    await start_copier(config, sessionmaker, bot, queue)  # type: ignore[arg-type]
    assert (await jobs.load(sessionmaker, task_id)).refunded_cents == PRICE
    assert await balance(sessionmaker) == PRICE + 100
    assert "возвращены на баланс" in bot.sent[0][1]


def test_balance_history_labels_the_copier_kinds() -> None:
    def line(kind: str, delta: int) -> str:
        op = BalanceOp(
            user_id=1,
            delta_cents=delta,
            balance_after_cents=0,
            kind=kind,
            note="задача №7",
            created_at=datetime(2026, 10, 30, tzinfo=UTC).replace(tzinfo=None),
        )
        return op_line(LedgerRow(op, None, None), UTC, False)

    assert "Копирование канала · задача №7" in line("copier", -400)
    assert "Возврат за копирование · задача №7" in line("copier_refund", 400)
