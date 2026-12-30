"""What a Stars refund leaves behind: it holds whatever order the updates come in, the money taken
back is no deposit, and the buyer never hears that the goods are given."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import StarsPayment, User
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil, stars_paid
from shop_bot.services.games.antifraud import available_to_withdraw
from shop_bot.services.stars_settle import settle
from tests.unit.stars_fakes import CONFIG, OWNER, payment, recording_bot, row, saved, sent
from tests.unit.test_stars_refund_wallet import _make_invoice, _pay, _refund

GAME_GOODS = [("game_stars", 500, 500), ("game_tries", 5, 125)]


async def _player(maker: async_sessionmaker) -> User:
    async with maker() as session:
        user = await session.get(User, OWNER)
        assert user is not None
        return user


async def _settled(maker: async_sessionmaker, invoice_id: int, charge: str) -> None:
    """Paid, the goods not given yet: the moment between settling and `fulfil.complete`."""
    received = stars_paid.Received.of(payment(f"inv-{invoice_id}", charge, 500), OWNER)
    async with maker() as session:
        uow = Uow(session)
        record, _ = await stars_paid.save(uow, received)
        assert await settle(uow, record.id) is not None


async def test_a_refund_seen_before_its_payment_credits_nothing(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    first = await _refund(sessionmaker, invoice_id, "ch-early", 500)
    again = await _refund(sessionmaker, invoice_id, "ch-early", 500)
    await _pay(sessionmaker, invoice_id, "ch-early", 500)
    async with sessionmaker() as session:
        await stars_paid.settle_stars(Uow(session), recording_bot(), CONFIG)
        assert await session.scalar(select(func.count()).select_from(StarsPayment)) == 1
    assert len(first) == 1 and "не зачислит" in first[0] and again == []
    assert (await _player(sessionmaker)).game_stars == 0
    assert (await row(sessionmaker, invoice_id)).status == "pending"
    record = await saved(sessionmaker, "ch-early")
    assert record is not None and record.status == "refunded"


async def test_a_refund_holds_for_a_payment_the_database_refused(
    sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The payment waits in memory for the job, and its refund comes first."""
    invoice_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    received = stars_paid.Received.of(payment(f"inv-{invoice_id}", "ch-mem", 500), OWNER)
    monkeypatch.setattr(stars_paid, "_unsaved", {received.charge_id: received})
    await _refund(sessionmaker, invoice_id, "ch-mem", 500)
    async with sessionmaker() as session:
        await stars_paid.settle_stars(Uow(session), recording_bot(), CONFIG)
    assert stars_paid._unsaved == {}
    assert (await _player(sessionmaker)).game_stars == 0


@pytest.mark.parametrize(("kind", "item", "stars"), GAME_GOODS)
async def test_refunded_money_is_no_deposit(
    sessionmaker: async_sessionmaker, kind: str, item: int, stars: int
) -> None:
    kept = await _make_invoice(sessionmaker, OWNER, kind, item, stars)
    await _pay(sessionmaker, kept, "ch-kept", stars)
    back = await _make_invoice(sessionmaker, OWNER, kind, item, stars)
    await _pay(sessionmaker, back, "ch-back", stars)

    async def deposits() -> tuple[int, int, bool]:
        async with sessionmaker() as session:
            uow = Uow(session)
            found = await uow.antifraud.activity(OWNER)
            _, need_deposit, _ = await available_to_withdraw(uow, OWNER, 100, 100)
            return found.deposited_stars, await uow.wallet.paid_total(OWNER), need_deposit

    assert await deposits() == (2 * stars, 2 * stars, False)
    await _refund(sessionmaker, back, "ch-back", stars)
    assert await deposits() == (stars, stars, False)
    await _refund(sessionmaker, kept, "ch-kept", stars)
    assert await deposits() == (0, 0, True)


@pytest.mark.parametrize("given", [False, True])
async def test_the_buyer_is_not_told_of_goods_that_were_refunded(
    sessionmaker: async_sessionmaker, given: bool
) -> None:
    """The refund comes before the goods are given, or before their message went out."""
    invoice_id = await _make_invoice(sessionmaker, OWNER, "game_stars", 500, 500)
    await _settled(sessionmaker, invoice_id, "ch-late")
    if given:
        async with sessionmaker() as session:
            assert await fulfil.deliver(Uow(session), invoice_id) is not None
    await _refund(sessionmaker, invoice_id, "ch-late", 500)
    bot = recording_bot()
    async with sessionmaker() as session:
        await fulfil.complete(Uow(session), bot, CONFIG, invoice_id)
        await fulfil.deliver_paid(Uow(session), bot, CONFIG)
    assert sent(bot, OWNER) == []
    assert (await _player(sessionmaker)).game_stars == 0
