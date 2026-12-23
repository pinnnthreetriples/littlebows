"""One failing step or one broken row of the background job never stops the others."""

import asyncio
from collections.abc import Iterator
from dataclasses import replace

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, jobs, menu_keys
from shop_bot.services.purchases import KINDS
from shop_bot.services.stars_paid import PAID_REPLY, stars_paid
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    archive,
    invoice,
    orders,
    payment,
    recording_bot,
    row,
    sent,
)

STEPS = (
    "settle_stars",
    "poll_crypto",
    "deliver_paid",
    "release_expired",
    "backfill_drafts",
    "announce_premium",
    "send_videos",
    "alert_deliveries",
    "send_admin_alerts",
    "tell_refunded",
    "send_prizes",
    "run_notices",
    "run_pings",
    "settle_decks",
    "expire_rests",
    "expire_sales",
    "send_reminders",
    "send_withdraw_notices",
    "start_repeats",
    "restore_menus",
    "check_payments",
    "trim_journal",
)


@pytest.fixture(autouse=True)
def forget() -> Iterator[None]:
    for seen in (fulfil._told, fulfil._alerted, menu_keys._checked):
        seen.clear()
    yield
    for seen in (fulfil._told, fulfil._alerted, menu_keys._checked):
        seen.clear()


def _fake_steps(monkeypatch: pytest.MonkeyPatch, broken: str, error: BaseException) -> list[str]:
    """Every step of `tick` replaced by one that notes its name; `broken` raises `error`."""
    ran: list[str] = []
    for name in STEPS:

        async def step(*_: object, name: str = name) -> None:
            ran.append(name)
            if name == broken:
                raise error

        monkeypatch.setattr(jobs, name, step)
    return ran


@pytest.mark.parametrize("broken", ["settle_stars", "send_videos", "send_withdraw_notices"])
async def test_a_failing_step_does_not_stop_the_others(
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    broken: str,
) -> None:
    ran = _fake_steps(monkeypatch, broken, RuntimeError("a bug"))
    await jobs.tick(recording_bot(), sessionmaker, CONFIG)
    assert ran == list(STEPS)
    [failure] = [r for r in caplog.records if r.name == jobs.logger.name]
    assert broken in failure.getMessage() and failure.exc_info is not None


async def test_a_cancelled_step_ends_the_tick(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran = _fake_steps(monkeypatch, "send_videos", asyncio.CancelledError())
    with pytest.raises(asyncio.CancelledError):
        await jobs.tick(recording_bot(), sessionmaker, CONFIG)
    assert ran == list(STEPS[: STEPS.index("send_videos") + 1])


async def test_what_a_step_left_uncommitted_is_kept(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The last player of the withdrawal notices who blocked the bot is marked with no commit."""
    async with sessionmaker() as session:
        session.add(User(id=OWNER, first_name="Анна"))
        await session.commit()
    _fake_steps(monkeypatch, "", RuntimeError())

    async def mark(uow: Uow, *_: object) -> None:
        await uow.users.mark_blocked([OWNER])

    monkeypatch.setattr(jobs, "send_withdraw_notices", mark)
    await jobs.tick(recording_bot(), sessionmaker, CONFIG)
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        assert user is not None and user.blocked


def _break_delivery(monkeypatch: pytest.MonkeyPatch, bad: int) -> None:
    real = KINDS["video"]

    async def deliver(uow: Uow, inv):
        if inv.id == bad:
            raise RuntimeError("secret-of-the-error")
        return await real.deliver(uow, inv)

    monkeypatch.setitem(KINDS, "video", replace(real, deliver=deliver))


async def test_a_broken_paid_invoice_stops_nobody_else(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    bad = await invoice(sessionmaker, OWNER, status="paid", count=1)
    good = await invoice(sessionmaker, OWNER + 1, status="paid", count=1)
    later: list[bool] = []

    async def restore(*_: object) -> None:
        later.append(True)

    monkeypatch.setattr(jobs, "restore_menus", restore)
    bot = recording_bot()
    with monkeypatch.context() as broken:
        _break_delivery(broken, bad)
        for _ in range(3):
            await jobs.tick(bot, sessionmaker, CONFIG)
    assert (await row(sessionmaker, good)).status == "delivered"
    assert (await row(sessionmaker, bad)).status == "paid"
    assert await orders(sessionmaker, OWNER) == [] and len(later) == 3
    [alert] = sent(bot, ADMIN_ID)
    assert f"№{bad} " in alert and "ошибки в боте" in alert and "secret" not in alert
    assert sent(bot, OWNER) == []  # the buyer hears nothing new
    await jobs.tick(bot, sessionmaker, CONFIG)  # the bug is fixed
    assert (await row(sessionmaker, bad)).status == "delivered"
    assert len(await orders(sessionmaker, OWNER)) == 1


async def test_a_failing_alert_does_not_break_the_loop_and_is_tried_again(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    bad = await invoice(sessionmaker, OWNER, status="paid", count=1)
    good = await invoice(sessionmaker, OWNER + 1, status="paid", count=1)
    _break_delivery(monkeypatch, bad)
    bot = recording_bot()

    async def broken(*_: object, **__: object) -> bool:
        raise RuntimeError("the alert failed")

    with monkeypatch.context() as down:
        down.setattr(fulfil, "to_admins", broken)
        await jobs.tick(bot, sessionmaker, CONFIG)
    assert (await row(sessionmaker, good)).status == "delivered"
    assert bad not in fulfil._alerted
    await jobs.tick(bot, sessionmaker, CONFIG)
    assert len(sent(bot, ADMIN_ID)) == 1


@pytest.mark.parametrize("part", ["complete", "announce"])
async def test_an_invoice_failing_outside_the_delivery_stops_no_other(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch, part: str
) -> None:
    await archive(sessionmaker)
    status = "paid" if part == "complete" else "delivered"
    bad = await invoice(sessionmaker, OWNER, status=status, count=1)
    good = await invoice(sessionmaker, OWNER + 1, status=status, count=1)
    real = getattr(fulfil, part)
    tried: list[int] = []

    async def flaky(*args: object) -> object:
        invoice_id = args[-1]
        tried.append(invoice_id)
        if invoice_id == bad:
            raise RuntimeError("one broken row")
        return await real(*args)

    async def waiting(*_: object) -> list:
        async with sessionmaker() as session:
            return [await Uow(session).invoices.get(i) for i in (bad, good)]

    monkeypatch.setattr(fulfil, part, flaky)
    async with sessionmaker() as session:
        uow = Uow(session)
        name = "paid_undelivered" if part == "complete" else "unannounced"
        monkeypatch.setattr(uow.invoices, name, waiting)
        await fulfil.deliver_paid(uow, recording_bot(), CONFIG)
    assert tried[:2] == [bad, good]


async def test_an_invoice_whose_poll_fails_stops_no_other(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = CONFIG.model_copy(update={"cryptobot_token": "1:token"})
    bad = await invoice(sessionmaker, OWNER, method="cryptobot", count=1)
    good = await invoice(sessionmaker, OWNER + 1, method="cryptobot", count=1)
    asked: list[int] = []

    async def check(uow: Uow, _client: object, inv) -> None:
        asked.append(inv.id)
        if inv.id == bad:
            await uow.invoices.expire(inv.id)  # a write left behind: rolled back
            raise RuntimeError("one broken row")

    monkeypatch.setattr(jobs, "provider", lambda *_: object())
    monkeypatch.setattr(jobs, "check_crypto", check)
    async with sessionmaker() as session:
        await jobs.poll_crypto(Uow(session), recording_bot(), config)
    assert asked == [bad, good]
    assert (await row(sessionmaker, bad)).status == "pending"


async def test_a_menu_that_fails_stops_no_other(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with sessionmaker() as session:
        for user_id in (OWNER, OWNER + 1):
            session.add(User(id=user_id, first_name="Анна", lang="ru"))
        await session.commit()
    tried: list[int] = []

    async def give(_uow: Uow, _bot: Bot, user_id: int, _lang: str | None) -> bool:
        tried.append(user_id)
        if len(tried) == 1:
            raise RuntimeError("one broken client")
        return True

    monkeypatch.setattr(menu_keys, "_give", give)
    async with sessionmaker() as session:
        await menu_keys.restore(Uow(session), recording_bot(), CONFIG)
    assert sorted(tried) == [OWNER, OWNER + 1]


async def test_a_stars_payment_of_a_broken_invoice_is_credited_and_the_buyer_hears_nothing(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    await archive(sessionmaker)
    bad = await invoice(sessionmaker, OWNER, count=1)
    _break_delivery(monkeypatch, bad)
    bot = recording_bot()
    async with sessionmaker() as session:
        paid = payment(f"inv-{bad}", "c1", total=80)
        assert await stars_paid(Uow(session), bot, CONFIG, paid, OWNER) == PAID_REPLY
    assert (await row(sessionmaker, bad)).status == "paid"
    assert sent(bot, OWNER) == [] and len(sent(bot, ADMIN_ID)) == 1
