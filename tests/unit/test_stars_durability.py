"""A stars payment survives database errors, restarts and concurrent deliveries."""

import asyncio
from collections.abc import AsyncIterator
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import event
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from shop_bot.db.base import Base
from shop_bot.db.models.shop import StarsPayment
from shop_bot.db.session import _sqlite_pragmas, make_sessionmaker
from shop_bot.repos.uow import Uow
from shop_bot.services import stars, stars_paid
from shop_bot.services.seed import seed
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    balance,
    charged,
    invoice,
    payment,
    recording_bot,
    saved,
    sent,
)

LOCKED = OperationalError("UPDATE", {}, Exception("database is locked"))


@pytest.fixture(autouse=True)
def fast_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(stars_paid, "RETRY_DELAYS", (0.0, 0.0, 0.0))
    stars_paid._unsaved.clear()
    stars_paid._alerted.clear()


@pytest.fixture
async def file_maker(tmp_path: Path) -> AsyncIterator[async_sessionmaker]:
    """A real WAL file database: sessions run on their own connections, like production."""
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path.as_posix()}/t.db")
    event.listen(engine.sync_engine, "connect", _sqlite_pragmas)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        await seed(session, demo=False)
    yield maker
    await engine.dispose()


async def _pay(maker: async_sessionmaker, payload: str, charge: str) -> str:
    async with maker() as session:
        bot = recording_bot()
        return await stars_paid.stars_paid(
            Uow(session), bot, CONFIG, payment(payload, charge), OWNER
        )


async def _job(maker: async_sessionmaker) -> list[str]:
    bot = recording_bot()
    async with maker() as session:
        await stars_paid.settle_stars(Uow(session), bot, CONFIG)
    return sent(bot, OWNER) + sent(bot, ADMIN_ID)


async def test_failed_credit_is_kept_and_the_job_credits_it_once(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    topup_id = await invoice(sessionmaker)
    attempts = 0

    async def locked(*_args: object) -> None:
        nonlocal attempts
        attempts += 1
        raise LOCKED

    with monkeypatch.context() as patch:
        patch.setattr(stars_paid, "settle", locked)
        reply = await _pay(sessionmaker, f"topup-{topup_id}", "ch-1")
    assert reply == stars_paid.SOON_REPLY and attempts == 3
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and record.status == "new"
    assert await balance(sessionmaker, OWNER) == 0
    first, second = await _job(sessionmaker), await _job(sessionmaker)
    assert "✅ Баланс пополнен на $10 (≈ 1 000 ₽)." in first and second == []
    assert await balance(sessionmaker, OWNER) == 1000
    assert await _pay(sessionmaker, f"topup-{topup_id}", "ch-1") == stars_paid.PAID_REPLY
    assert await balance(sessionmaker, OWNER) == 1000


async def test_unsaved_payment_is_announced_and_saved_by_the_job(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    topup_id = await invoice(sessionmaker)

    async def locked(*_args: object) -> None:
        raise LOCKED

    bot = recording_bot()
    with monkeypatch.context() as patch:
        patch.setattr(stars_paid, "save", locked)
        async with sessionmaker() as session:
            reply = await stars_paid.stars_paid(
                Uow(session), bot, CONFIG, payment(f"topup-{topup_id}", "ch-1"), OWNER
            )
    assert reply == stars_paid.SOON_REPLY
    assert any("ch-1" in t and f"id {OWNER}" in t for t in sent(bot, ADMIN_ID))
    assert await saved(sessionmaker, "ch-1") is None
    await _job(sessionmaker)
    assert await balance(sessionmaker, OWNER) == 1000 and not stars_paid._unsaved


async def test_a_broken_payment_neither_blocks_others_nor_hides(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        for charge in ("bad", "good"):
            row = StarsPayment(
                charge_id=charge, payer_id=OWNER, payload="x", currency="XTR", total_amount=77
            )
            await uow.stars_payments.add(row)
        await uow.commit()
    bad = await saved(sessionmaker, "bad")
    assert bad is not None
    real = stars_paid.settle

    async def buggy(uow: Uow, payment_id: int) -> object:
        if payment_id == bad.id:
            raise RuntimeError("bug")
        return await real(uow, payment_id)

    async with sessionmaker() as session:  # make the broken one old enough to alert about
        uow = Uow(session)
        stored = await uow.stars_payments.get(bad.id)
        assert stored is not None
        stored.received_at = datetime(2020, 1, 1)
        await uow.commit()
    monkeypatch.setattr(stars_paid, "settle", buggy)
    first, second = await _job(sessionmaker), await _job(sessionmaker)
    assert sum(f"№{bad.id} не зачисляется" in t for t in first + second) == 1
    assert await balance(sessionmaker, OWNER) == 100  # the good one: 77 ⭐ -> $1.00


@pytest.mark.parametrize("with_job", [False, True])
async def test_concurrent_deliveries_credit_once(
    file_maker: async_sessionmaker, with_job: bool
) -> None:
    topup_id = await invoice(file_maker)
    payload = f"topup-{topup_id}"
    runs = [_pay(file_maker, payload, "ch-1"), _pay(file_maker, payload, "ch-1")]
    replies = await asyncio.gather(*runs, *([_job(file_maker)] if with_job else []))
    assert replies[:2] == [stars_paid.PAID_REPLY] * 2
    assert await balance(file_maker, OWNER) == 1000
    assert [t.id for t in await charged(file_maker, "ch-1")] == [topup_id]


async def test_pre_checkout_never_raises_or_hangs(
    uow: Uow, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def locked(*_args: object) -> None:
        raise LOCKED

    async def slow(*_args: object) -> None:
        await asyncio.sleep(5)

    monkeypatch.setattr(stars, "checkout_error", locked)
    assert await stars.checkout_verdict(uow, OWNER, "topup-1", "XTR", 770) == stars.CHECK_FAILED
    monkeypatch.setattr(stars, "checkout_error", slow)
    monkeypatch.setattr(stars, "CHECKOUT_SECONDS", 0.01)
    assert await stars.checkout_verdict(uow, OWNER, "topup-1", "XTR", 770) == stars.CHECK_FAILED
