"""Every way stars can arrive ends as dollars on the payer's balance, exactly once."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.stars_paid import MANUAL_REPLY, PAID_REPLY, stars_paid
from tests.handlers.harness import ADMIN_ID
from tests.unit.stars_fakes import (
    CONFIG,
    OWNER,
    PAYER,
    balance,
    charged,
    invoice,
    payment,
    recording_bot,
    saved,
    sent,
    topup_count,
)


async def _pay(
    maker: async_sessionmaker, payer: int | None, payload: str, charge: str, **kw: object
) -> tuple[str, list[str]]:
    bot = recording_bot()
    async with maker() as session:
        reply = await stars_paid(Uow(session), bot, CONFIG, payment(payload, charge, **kw), payer)
    return reply, sent(bot, ADMIN_ID)


async def _set_price(maker: async_sessionmaker, price: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set("star_price_usd", price)
        await uow.commit()


async def test_invoice_paid_as_issued_is_credited_once(sessionmaker: async_sessionmaker) -> None:
    topup_id = await invoice(sessionmaker)
    reply, admins = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1")
    again, admins_again = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1")
    assert reply == again == PAID_REPLY
    assert await balance(sessionmaker, OWNER) == 1000
    [topup] = await charged(sessionmaker, "ch-1")
    assert (topup.id, topup.status, topup.amount_cents) == (topup_id, "paid", 1000)
    assert len(admins) == 1 and "💰 Пополнение $10" in admins[0] and "ch-1" in admins[0]
    assert "⚠️" not in admins[0] and admins_again == []
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and (record.status, record.topup_id) == ("credited", topup_id)
    assert (record.payer_id, record.total_amount, record.currency) == (OWNER, 770, "XTR")


async def test_same_invoice_paid_twice_credits_the_second_at_the_invoice_rate(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)
    await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1")
    await _set_price(sessionmaker, "0.02")  # stars got dearer: the invoice rate still applies
    reply, admins = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-2")
    assert reply == PAID_REPLY
    assert await balance(sessionmaker, OWNER) == 2000
    [extra] = await charged(sessionmaker, "ch-2")
    assert (extra.id != topup_id, extra.user_id, extra.status) == (True, OWNER, "paid")
    assert (extra.amount_cents, extra.stars, extra.method) == (1000, 770, "stars")
    assert any(f"закрытому счёту №{topup_id}" in t and "$10 за 770 ⭐" in t for t in admins)
    assert not any("Верните" in t for t in admins)


async def test_lower_star_price_caps_a_fallback_credit(sessionmaker: async_sessionmaker) -> None:
    topup_id = await invoice(sessionmaker)
    await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1")
    await _set_price(sessionmaker, "0.01")
    await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-2")
    assert [t.amount_cents for t in await charged(sessionmaker, "ch-2")] == [770]


async def test_payment_after_cancel_is_credited(sessionmaker: async_sessionmaker) -> None:
    topup_id = await invoice(sessionmaker, status="cancelled")
    reply, _ = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1")
    assert reply == PAID_REPLY
    assert await balance(sessionmaker, OWNER) == 1000
    assert [t.id for t in await charged(sessionmaker, "ch-1")] == [topup_id]


async def test_foreign_invoice_credits_the_payer_not_the_owner(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)  # PAYER is not even a user of the shop yet
    reply, admins = await _pay(sessionmaker, PAYER, f"topup-{topup_id}", "ch-1")
    assert reply == PAID_REPLY
    assert (await balance(sessionmaker, PAYER), await balance(sessionmaker, OWNER)) == (1000, 0)
    async with sessionmaker() as session:
        own = await Uow(session).topups.get(topup_id)
        assert own is not None and (own.status, own.stars_charge_id) == ("pending", None)
    [extra] = await charged(sessionmaker, "ch-1")
    assert extra.user_id == PAYER
    assert any(f"чужому счёту №{topup_id}" in t for t in admins)


async def test_unknown_payload_is_credited_at_the_current_rate(
    sessionmaker: async_sessionmaker,
) -> None:
    for number, payload in enumerate(["topup-999", "hello", "topup-01", ""]):
        reply, admins = await _pay(sessionmaker, PAYER, payload, f"ch-{number}", total=77)
        assert reply == PAID_REPLY
        assert any("неизвестному счёту" in t and "$0.013 за звезду" in t for t in admins)
    assert await balance(sessionmaker, PAYER) == 400  # 77 ⭐ × $0.013 = $1.001 -> $1.00 each


async def test_wrong_amount_is_credited_by_the_stars_at_the_invoice_rate(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)
    reply, admins = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-1", total=500)
    assert reply == PAID_REPLY
    assert await balance(sessionmaker, OWNER) == 649  # 1000 × 500 / 770 = 649.35 -> 649
    async with sessionmaker() as session:
        own = await Uow(session).topups.get(topup_id)
        assert own is not None and own.status == "pending"  # still payable as issued
    assert any("с другой суммой" in t for t in admins)


async def test_other_currency_waits_for_the_admins(sessionmaker: async_sessionmaker) -> None:
    topup_id = await invoice(sessionmaker)
    reply, admins = await _pay(
        sessionmaker, OWNER, f"topup-{topup_id}", "ch-1", total=1000, currency="USD"
    )
    again, admins_again = await _pay(
        sessionmaker, OWNER, f"topup-{topup_id}", "ch-1", total=1000, currency="USD"
    )
    assert reply == again == MANUAL_REPLY
    assert await balance(sessionmaker, OWNER) == 0
    record = await saved(sessionmaker, "ch-1")
    assert record is not None and record.status == "manual"
    assert len(admins) == 1 and "вручную" in admins[0] and admins_again == []


async def test_charge_credited_before_the_ledger_existed_adds_nothing(
    sessionmaker: async_sessionmaker,
) -> None:
    topup_id = await invoice(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.topups.claim(topup_id, ("pending",), status="paid", stars_charge_id="ch-old")
        await uow.users.add_balance(OWNER, 1000, kind="topup", topup_id=topup_id)
        await uow.commit()
    reply, admins = await _pay(sessionmaker, OWNER, f"topup-{topup_id}", "ch-old")
    assert reply == PAID_REPLY and admins == []
    assert await balance(sessionmaker, OWNER) == 1000
    record = await saved(sessionmaker, "ch-old")
    assert record is not None and (record.status, record.topup_id) == ("credited", topup_id)


async def test_buyer_hears_from_the_shop_bot(sessionmaker: async_sessionmaker) -> None:
    topup_id = await invoice(sessionmaker)
    bot = recording_bot()
    async with sessionmaker() as session:
        await stars_paid(Uow(session), bot, CONFIG, payment(f"topup-{topup_id}", "c"), OWNER)
    assert sent(bot, OWNER) == ["✅ Баланс пополнен на $10 (≈ 1 000 ₽)."]
    assert await topup_count(sessionmaker) == 1  # the invoice itself, no extra row
