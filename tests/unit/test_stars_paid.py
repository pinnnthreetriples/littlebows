"""Every way stars can arrive ends in the goods given exactly once, or in the admins hands."""

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services import stars_paid as module
from shop_bot.services.messenger import Unreachable
from shop_bot.services.stars_paid import MANUAL_REPLY, PAID_REPLY, stars_paid
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import (
    CONFIG,
    LINKS,
    OWNER,
    PAYER,
    archive,
    invoice,
    orders,
    payment,
    recording_bot,
    row,
    saved,
    sent,
)


async def _pay(
    maker: async_sessionmaker, payer: int | None, payload: str, charge: str, **kw: object
) -> tuple[str, list[str], list[str]]:
    bot = recording_bot()
    async with maker() as session:
        reply = await stars_paid(Uow(session), bot, CONFIG, payment(payload, charge, **kw), payer)
    return reply, sent(bot, OWNER), sent(bot, ADMIN_ID)


async def test_invoice_paid_as_issued_gives_the_videos_once(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    reply, buyer, admins = await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-1")
    again, buyer_again, _ = await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-1")
    assert reply == again == PAID_REPLY
    [order] = await orders(sessionmaker, OWNER)
    given = order.content.splitlines()
    assert len(set(given)) == 2 and set(given) <= set(LINKS) and order.total_cents == 200
    assert all(link in buyer[0] for link in given) and buyer_again == []
    assert admins == []  # no purchase notifications: only trouble is reported
    done = await row(sessionmaker, invoice_id)
    assert (done.status, done.stars_charge_id, done.order_id) == ("delivered", "ch-1", order.id)
    assert done.notified_at is not None
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and (record.status, record.invoice_id) == ("credited", invoice_id)


async def test_a_stranger_cannot_pay_somebody_elses_invoice(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    reply, _, admins = await _pay(sessionmaker, PAYER, f"inv-{invoice_id}", "ch-1")
    assert reply == MANUAL_REPLY
    assert await orders(sessionmaker, OWNER) == [] and await orders(sessionmaker, PAYER) == []
    assert (await row(sessionmaker, invoice_id)).status == "pending"
    assert len(admins) == 1 and "ch-1" in admins[0] and f"id {PAYER}" in admins[0]
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and record.status == "manual"


async def test_wrong_amount_unknown_invoice_and_wrong_currency_go_to_the_admins(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    cases = [
        (f"inv-{invoice_id}", "ch-a", {"total": 159}),
        ("inv-999", "ch-b", {}),
        ("topup-1", "ch-c", {}),  # an invoice of the retired balance top-ups
        (f"inv-{invoice_id}", "ch-d", {"currency": "USD"}),
    ]
    for payload, charge, extra in cases:
        reply, _, admins = await _pay(sessionmaker, OWNER, payload, charge, **extra)
        assert reply == MANUAL_REPLY and len(admins) == 1 and charge in admins[0]
        record = await saved(sessionmaker, charge)
        assert record is not None and record.status == "manual" and record.invoice_id is None
    assert await orders(sessionmaker, OWNER) == []
    assert (await row(sessionmaker, invoice_id)).status == "pending"


async def test_the_same_invoice_paid_twice_delivers_once_and_flags_the_second(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-1")
    reply, buyer, admins = await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-2")
    assert reply == MANUAL_REPLY  # the payer hears that the money is seen
    assert len(buyer) == 1 and "160 ⭐ дошёл" in buyer[0]
    assert len(await orders(sessionmaker, OWNER)) == 1
    assert len(admins) == 1 and "ch-2" in admins[0] and "уже оплачен" in admins[0]


async def test_a_payer_who_blocked_the_bot_does_not_break_the_second_payment(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def blocked(*_: object, **__: object) -> None:
        raise Unreachable("blocked")

    await archive(sessionmaker)
    invoice_id = await invoice(sessionmaker)
    await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-1")
    monkeypatch.setattr(module, "send_screen", blocked)
    reply, _, admins = await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-2")
    assert reply == MANUAL_REPLY and len(admins) == 1 and "ch-2" in admins[0]


async def test_an_expired_or_cancelled_invoice_that_gets_paid_is_still_delivered(
    sessionmaker: async_sessionmaker,
) -> None:
    await archive(sessionmaker)
    late = await invoice(sessionmaker, status="expired")
    dropped = await invoice(sessionmaker, status="cancelled")
    await _pay(sessionmaker, OWNER, f"inv-{late}", "ch-1")
    await _pay(sessionmaker, OWNER, f"inv-{dropped}", "ch-2")
    assert len(await orders(sessionmaker, OWNER)) == 2
    assert {(await row(sessionmaker, n)).status for n in (late, dropped)} == {"delivered"}


async def test_an_empty_archive_keeps_the_payment_and_the_job_delivers_later(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await invoice(sessionmaker)
    fulfil._told.clear()
    fulfil._alerted.clear()
    reply, buyer, admins = await _pay(sessionmaker, OWNER, f"inv-{invoice_id}", "ch-1")
    assert reply == PAID_REPLY
    assert (await row(sessionmaker, invoice_id)).status == "paid"
    assert len(buyer) == 1 and "Оплата получена" in buyer[0]
    assert len(admins) == 1 and f"№{invoice_id}" in admins[0]
    bot = recording_bot()
    async with sessionmaker() as session:  # still nothing to give: neither side is told again
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert sent(bot, OWNER) == [] and sent(bot, ADMIN_ID) == []
    await archive(sessionmaker)
    async with sessionmaker() as session:
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert len(await orders(sessionmaker, OWNER)) == 1
    assert len(sent(bot, OWNER)) == 1 and any(link in sent(bot, OWNER)[0] for link in LINKS)
    assert (await row(sessionmaker, invoice_id)).status == "delivered"
