"""Promo-code limits: a use is counted when a purchase is paid, never above the total or the
per-person limit, however many purchases are paid or taken for free at once."""

import asyncio
from datetime import UTC, datetime

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode, PromoUse, User
from shop_bot.repos.uow import Uow
from shop_bot.services import promo
from shop_bot.services.checkout import open_free
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import mark_paid
from shop_bot.services.lifetime import utc_now
from tests.unit.promo_fakes import NOW, make_code, paid_invoice
from tests.video_stock import stock


async def _paid_at_once(maker: async_sessionmaker, user_ids: list[int], code: str) -> list[bool]:
    """Every user pays an invoice with `code` at the same moment, each in its own session."""
    async with maker() as session:
        uow = Uow(session)
        invoices = [await paid_invoice(uow, user_id, code) for user_id in user_ids]
        await uow.commit()
        ids = [invoice.id for invoice in invoices]

    async def pay(invoice_id: int) -> bool:
        async with maker() as session:
            uow = Uow(session)
            claimed = await mark_paid(uow, invoice_id)
            await uow.commit()
            return claimed

    return await asyncio.gather(*(pay(i) for i in ids))


async def _stored(maker: async_sessionmaker, code: str) -> tuple[int, int]:
    async with maker() as session:
        stored = await session.scalar(select(PromoCode).where(PromoCode.code == code))
        assert stored is not None
        rows = await session.scalar(select(func.count()).select_from(PromoUse))
        return stored.uses, int(rows or 0)


async def test_the_total_limit_holds_when_many_pay_at_once(filedb: async_sessionmaker) -> None:
    async with filedb() as session:
        session.add(make_code(max_uses=3))
        await session.commit()
    paid = await _paid_at_once(filedb, list(range(100, 110)), "SALE")
    assert all(paid)  # everybody paid: the goods are given to all
    assert await _stored(filedb, "SALE") == (3, 3)  # but the code is counted only to its limit


async def test_the_per_person_limit_holds_when_one_person_pays_twice_at_once(
    filedb: async_sessionmaker,
) -> None:
    async with filedb() as session:
        session.add(make_code(per_user=1))
        await session.commit()
    await _paid_at_once(filedb, [200, 200, 200, 201], "SALE")
    assert await _stored(filedb, "SALE") == (2, 2)  # one use for person 200, one for person 201


async def test_an_unlimited_code_counts_every_purchase(filedb: async_sessionmaker) -> None:
    async with filedb() as session:
        session.add(make_code())
        await session.commit()
    await _paid_at_once(filedb, [300, 300, 301, 302], "SALE")
    assert await _stored(filedb, "SALE") == (4, 4)


async def test_a_payment_counted_twice_is_one_use(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(make_code(max_uses=5))
        invoice = await paid_invoice(uow, 9)
        await uow.commit()
        assert await mark_paid(uow, invoice.id) is True
        await uow.commit()
        assert await mark_paid(uow, invoice.id) is False  # the poller and the job both saw it
        await uow.commit()
    assert await _stored(sessionmaker, "SALE") == (1, 1)


async def test_an_unpaid_invoice_uses_nothing(sessionmaker: async_sessionmaker) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(make_code(max_uses=1))
        await paid_invoice(uow, 9)
        await uow.commit()
    assert await _stored(sessionmaker, "SALE") == (0, 0)


async def test_paying_forgets_the_code_the_buyer_had_applied(uow: Uow) -> None:
    uow.add(make_code())
    invoice = await paid_invoice(uow, 4)
    user = await uow.users.get(4)
    assert user is not None
    user.promo_code = "SALE"
    await uow.flush()
    assert await promo.consume(uow, invoice, utc_now())
    await uow.refresh(user)
    assert user.promo_code is None  # a code gives a discount on ONE purchase


async def test_a_refunded_purchase_gives_the_use_back(uow: Uow) -> None:
    code = make_code(max_uses=1)
    uow.add(code)
    invoice = await paid_invoice(uow, 4)
    await uow.flush()
    assert await promo.consume(uow, invoice, NOW)
    await uow.promos.release(invoice.id)
    await uow.refresh(code)
    assert code.uses == 0 and await uow.promos.uses_count(code.id) == 0
    assert await promo.refusal(uow, code, 4, "video", NOW) is None


async def test_a_deleted_code_takes_its_uses_with_it(uow: Uow) -> None:
    code = make_code()
    uow.add(code)
    invoice = await paid_invoice(uow, 4)
    await uow.flush()
    await promo.consume(uow, invoice, NOW)
    await uow.promos.remove(code)
    assert await uow.promos.by_code("SALE") is None
    assert await uow.promos.uses_count(code.id) == 0


async def test_the_users_of_a_code_come_latest_first_with_their_time(uow: Uow) -> None:
    code = make_code()
    uow.add(code)
    await uow.flush()
    for user_id in (11, 12, 13):
        invoice = await paid_invoice(uow, user_id)
        await uow.flush()
        await promo.consume(uow, invoice, datetime(2026, 11, user_id - 10, 9, 0, tzinfo=UTC))
    found = await uow.promos.users_of(code.id, 2, 0)
    assert [(user.id, at.day) for user, at in found] == [(13, 3), (12, 2)]
    assert [user.id for user, _ in await uow.promos.users_of(code.id, 2, 2)] == [11]


async def _with_applied_code(maker: async_sessionmaker, user_ids: list[int], **changes: object):
    async with maker() as session:
        uow = Uow(session)
        await stock(uow, [f"https://mega.nz/file/v{n}#key" for n in range(5)])
        session.add(make_code(percent=100, **changes))
        for user_id in user_ids:
            session.add(User(id=user_id, first_name="t", promo_code="SALE"))
        await uow.commit()


async def _free(maker: async_sessionmaker, user_id: int) -> bool:
    async with maker() as session:
        try:
            await open_free(Uow(session), user_id, "video", 1)
        except Notice:
            return False
        return True


async def test_a_hundred_percent_code_with_one_use_goes_to_one_of_many_at_once(
    filedb: async_sessionmaker,
) -> None:
    await _with_applied_code(filedb, [1, 2, 3, 4, 5, 6], max_uses=1)
    taken = await asyncio.gather(*(_free(filedb, user_id) for user_id in range(1, 7)))
    assert taken.count(True) == 1
    assert await _stored(filedb, "SALE") == (1, 1)


async def test_one_person_tapping_the_free_button_twice_at_once_gets_one_order(
    filedb: async_sessionmaker,
) -> None:
    await _with_applied_code(filedb, [1])
    taken = await asyncio.gather(*(_free(filedb, 1) for _ in range(4)))
    assert taken.count(True) == 1  # the first tap takes the buyer's code, the others find none
    assert await _stored(filedb, "SALE") == (1, 1)


@pytest.mark.parametrize("limit", [{"per_user": 1}, {"max_uses": 10}])
async def test_a_free_order_is_only_made_for_a_hundred_percent_code(
    filedb: async_sessionmaker, limit: dict[str, int]
) -> None:
    await _with_applied_code(filedb, [1], **limit)
    async with filedb() as session:
        await session.execute(PromoCode.__table__.update().values(percent=60))
        await session.commit()
    assert not await _free(filedb, 1)
    assert await _stored(filedb, "SALE") == (0, 0)
