"""Refunds of delivered game_stars and game_tries claw back what remains and ban on shortfall."""

from datetime import UTC, datetime, timedelta

import pytest
from aiogram.types import RefundedPayment
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.stars_payments import StarsPaymentRepo
from shop_bot.repos.uow import Uow
from shop_bot.services import stars_refund
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.stars_refund import stars_refunded
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import CONFIG, OWNER, payment, recording_bot, row, saved, sent


async def _make_invoice(
    maker: async_sessionmaker, user_id: int, kind: str, item: int, stars: int
) -> int:
    now = datetime.now(UTC).replace(tzinfo=None)
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(user_id) is None:
            uow.add(User(id=user_id))
            await uow.flush()
        inv = Invoice(
            user_id=user_id,
            kind=kind,
            item=item,
            method="stars",
            cents=stars,
            stars=stars,
            expires_at=now + timedelta(hours=1),
        )
        await uow.invoices.add(inv)
        inv.external_id, inv.pay_url = f"stars:{inv.id}", "https://pay.test/link"
        await uow.commit()
        return inv.id


async def _pay(
    maker: async_sessionmaker, invoice_id: int, charge: str, total: int, payer: int = OWNER
) -> None:
    async with maker() as session:
        await stars_paid(
            Uow(session),
            recording_bot(),
            CONFIG,
            payment(f"inv-{invoice_id}", charge, total),
            payer,
        )


async def _refund(maker: async_sessionmaker, invoice_id: int, charge: str, total: int) -> list[str]:
    bot = recording_bot()
    refund = RefundedPayment(
        currency="XTR",
        total_amount=total,
        invoice_payload=f"inv-{invoice_id}",
        telegram_payment_charge_id=charge,
    )
    async with maker() as session:
        await stars_refunded(Uow(session), bot, CONFIG, refund)
    return sent(bot, ADMIN_ID)


async def test_refund_claws_back_unspent_game_stars_once(
    sessionmaker: async_sessionmaker,
) -> None:
    inv_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    await _pay(sessionmaker, inv_id, "ch-full", 500)
    first = await _refund(sessionmaker, inv_id, "ch-full", 500)
    again = await _refund(sessionmaker, inv_id, "ch-full", 500)
    assert len(first) == 1 and "списано 500 звёзд" in first[0] and again == []
    assert (await row(sessionmaker, inv_id)).status == "delivered"
    sp = await saved(sessionmaker, "ch-full")
    assert sp is not None and sp.status == "refunded"
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        moves = list(await session.scalars(select(StarMove).order_by(StarMove.id)))
    assert user is not None and user.game_stars == 0 and not user.banned
    assert [(m.kind, m.amount, m.ref) for m in moves] == [
        ("topup", 500, inv_id),
        ("refund", -500, inv_id),
    ]


async def test_refund_with_shortfall_takes_remaining_and_bans_player(
    sessionmaker: async_sessionmaker,
) -> None:
    inv_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    await _pay(sessionmaker, inv_id, "ch-part", 500)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.change(OWNER, -300, "spin")
        await uow.wallet.change(OWNER, 100, "win")
        await uow.commit()
    report = await _refund(sessionmaker, inv_id, "ch-part", 500)
    assert len(report) == 1
    assert "списано 300 звёзд" in report[0] and "уже потрачено 200 звёзд" in report[0]
    assert "Аккаунт заблокирован" in report[0]
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
    assert user is not None and user.game_stars == 0 and user.game_stars_out == 0 and user.banned


async def test_refund_with_shortfall_does_not_ban_admin(
    sessionmaker: async_sessionmaker,
) -> None:
    inv_id = await _make_invoice(sessionmaker, ADMIN_ID, "game_stars", 200, 200)
    await _pay(sessionmaker, inv_id, "ch-adm", 200, payer=ADMIN_ID)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.change(ADMIN_ID, -150, "spin")
        await uow.commit()
    report = await _refund(sessionmaker, inv_id, "ch-adm", 200)
    assert len(report) == 1 and "админа не заблокирован" in report[0]
    async with sessionmaker() as session:
        admin = await session.get(User, ADMIN_ID)
    assert admin is not None and admin.game_stars == 0 and not admin.banned


async def test_refund_claws_back_game_tries_and_bans_on_shortfall(
    sessionmaker: async_sessionmaker,
) -> None:
    inv_id = await _make_invoice(sessionmaker, OWNER, "game_tries", 5, 125)
    await _pay(sessionmaker, inv_id, "ch-tries", 125)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.take_try(OWNER, "bought", kind="play")
        await uow.users.take_try(OWNER, "bought", kind="play")
        await uow.commit()
    report = await _refund(sessionmaker, inv_id, "ch-tries", 125)
    assert len(report) == 1
    assert "списано 3 попыток" in report[0] and "уже потрачено 2 попыток" in report[0]
    assert "Аккаунт заблокирован" in report[0]
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        moves = list(await session.scalars(select(TryKeyMove).order_by(TryKeyMove.id)))
    assert user is not None and user.game_tries == 0 and user.banned
    assert [(m.what, m.kind, m.amount, m.ref) for m in moves] == [
        ("bought", "buy", 5, inv_id),
        ("bought", "play", -1, None),
        ("bought", "play", -1, None),
        ("bought", "refund", -3, inv_id),
    ]


async def test_the_report_warns_of_a_withdrawal_that_waits(
    sessionmaker: async_sessionmaker,
) -> None:
    """The owner sends the stars by hand: he must not pay out what a refunded top-up won."""
    inv_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    await _pay(sessionmaker, inv_id, "ch-out", 500)
    async with sessionmaker() as session:
        await Uow(session).wallet.add_payout(OWNER, 600, "wd-refunded-1")
        await session.commit()
    [report] = await _refund(sessionmaker, inv_id, "ch-out", 500)
    assert "ждёт вывод ⭐ 600: не отправляйте" in report


async def test_one_database_error_does_not_lose_a_refund(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    inv_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    await _pay(sessionmaker, inv_id, "ch-busy", 500)
    real, calls = StarsPaymentRepo.mark_refunded, []

    async def busy_once(self: StarsPaymentRepo, payment_id: int, status: str) -> bool:
        calls.append(payment_id)
        if len(calls) == 1:
            raise OperationalError("UPDATE", {}, Exception("database is locked"))
        return await real(self, payment_id, status)

    monkeypatch.setattr(StarsPaymentRepo, "mark_refunded", busy_once)
    monkeypatch.setattr(stars_refund, "RETRY_DELAYS", (0.0, 0.0))
    [report] = await _refund(sessionmaker, inv_id, "ch-busy", 500)
    payment = await saved(sessionmaker, "ch-busy")
    assert "списано 500 звёзд" in report
    assert payment is not None and payment.status == "refunded" and len(calls) == 2
