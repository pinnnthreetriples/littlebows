"""A guest of the site moving into a Telegram account when both have a copy of one premium offer: the
paid copy is never lost, a second payment is owed back, a hold too many is given up."""

import asyncio
from types import SimpleNamespace

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.db.models.shop import Order, User
from shop_bot.handlers.admin.premium_buyers import owed_panel
from shop_bot.repos.uow import Uow
from shop_bot.services import web_guests
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium import bought_screen
from shop_bot.services.premium_alerts import announce
from shop_bot.services.web_guests import Merged
from tests.handlers.harness import ADMIN_ID
from tests.unit.premium_shop import hold, invoice, offer, pay
from tests.unit.stars_fakes import CONFIG, recording_bot, sent

TG = 777
STOCK = 5
GUEST, OWN = "the guest's invoice", "the account's invoice"
HELD, SOLD = "held", "sold"


async def _guest(maker: async_sessionmaker) -> int:
    async with maker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        if await uow.users.get(TG) is None:
            uow.add(User(id=TG, first_name="Таня"))
        await uow.commit()
        return guest_id


async def _copy(maker: async_sessionmaker, user_id: int, offer_id: int, status: str) -> int:
    """The person's held or sold copy; its invoice."""
    invoice_id = await invoice(maker, user_id, offer_id, method="cryptobot")
    assert await hold(maker, invoice_id) is None
    if status == SOLD:
        assert await pay(maker, invoice_id) is not None
    return invoice_id


async def _both(maker: async_sessionmaker, guests: str, own: str) -> tuple[int, int, dict]:
    """An offer both have a copy of: the guest, the offer, the invoices by whose they are."""
    offer_id = await offer(maker, stock=STOCK)
    guest_id = await _guest(maker)
    theirs = await _copy(maker, guest_id, offer_id, guests)
    return guest_id, offer_id, {theirs: GUEST, await _copy(maker, TG, offer_id, own): OWN}


async def _merge(maker: async_sessionmaker, guest_id: int) -> Merged:
    """One `/start web_…` as the bot runs it: its own session, committed at the end."""
    async with maker() as session:
        uow = Uow(session)
        merged = await web_guests.merge(uow, guest_id, TG)
        await uow.commit()
        return merged


async def _copies(maker: async_sessionmaker, invoices: dict) -> set[tuple]:
    """(status, whose invoice) of every copy; they are all the account's, no key is broken."""
    async with maker() as session:
        rows = list(await session.scalars(select(PremiumPurchase)))
        assert {row.user_id for row in rows} == {TG}
        assert (await session.execute(text("PRAGMA foreign_key_check"))).all() == []
        found = [(row.status, invoices.get(row.invoice_id)) for row in rows]
        assert len(found) == len(set(found))
        return set(found)


async def _sold_and_left(maker: async_sessionmaker, offer_id: int) -> tuple[int, int]:
    async with maker() as session:
        uow = Uow(session)
        found = await uow.premium.get(offer_id)
        assert found is not None
        sold = await uow.premium.sold_count(offer_id)
        return sold, await uow.premium.left(found, utc_now())


async def _told(maker: async_sessionmaker) -> list[str]:
    """What the admins are told now."""
    bot = recording_bot()
    async with maker() as session:
        await announce(Uow(session), bot, CONFIG)
    return sent(bot, ADMIN_ID)


@pytest.mark.parametrize(
    ("guests", "own", "copies", "sold"),
    [
        (SOLD, SOLD, {("refund_due", GUEST), (SOLD, OWN)}, 1),
        (SOLD, HELD, {(SOLD, GUEST), ("released", None)}, 1),
        (HELD, SOLD, {("released", None), (SOLD, OWN)}, 1),
        (HELD, HELD, {("released", None), (HELD, OWN)}, 0),
    ],
)
async def test_of_two_live_copies_the_right_one_stays(
    migrated: async_sessionmaker, guests: str, own: str, copies: set, sold: int
) -> None:
    guest_id, offer_id, invoices = await _both(migrated, guests, own)

    assert await _merge(migrated, guest_id) is Merged.MOVED

    assert await _copies(migrated, invoices) == copies
    assert await _sold_and_left(migrated, offer_id) == (sold, STOCK - 1)
    async with migrated() as session:  # the videos already on their way still go out
        given = await session.execute(select(Order.user_id, Order.status))
        assert given.all() == [(TG, "delivering")] * [guests, own].count(SOLD)

    assert await _merge(migrated, guest_id) is Merged.NOTHING
    assert await _copies(migrated, invoices) == copies


@pytest.mark.parametrize("status", ["released", "expired", "refund_due", "refunded"])
async def test_a_copy_that_is_not_live_comes_along_as_it_is(
    migrated: async_sessionmaker, status: str
) -> None:
    guest_id, offer_id, invoices = await _both(migrated, SOLD, SOLD)
    async with migrated() as session:
        guests = update(PremiumPurchase).where(PremiumPurchase.user_id == guest_id)
        await session.execute(guests.values(status=status))
        await session.commit()

    assert await _merge(migrated, guest_id) is Merged.MOVED

    assert await _copies(migrated, invoices) == {(status, GUEST), (SOLD, OWN)}
    assert await _sold_and_left(migrated, offer_id) == (1, STOCK - 1)


async def test_copies_of_different_offers_do_not_meet(migrated: async_sessionmaker) -> None:
    guest_id = await _guest(migrated)
    first, second = [await offer(migrated, number=n, stock=STOCK) for n in (7, 8)]
    invoices = {
        await _copy(migrated, guest_id, first, SOLD): GUEST,
        await _copy(migrated, TG, second, HELD): OWN,
    }

    assert await _merge(migrated, guest_id) is Merged.MOVED

    assert await _copies(migrated, invoices) == {(SOLD, GUEST), (HELD, OWN)}


async def test_the_admins_learn_of_the_double_payment_and_why(
    migrated: async_sessionmaker,
) -> None:
    guest_id, _, invoices = await _both(migrated, SOLD, SOLD)
    assert len(await _told(migrated)) == 2  # the two sales, a moment before the move
    await _merge(migrated, guest_id)

    said = await _told(migrated)

    assert len(said) == 1  # at once and not as a reminder
    assert "Нужен возврат: " in said[0] and "$2 CryptoBot" in said[0]
    assert "уже получил эту копию (повторная оплата)" in said[0]
    async with migrated() as session:
        uow = Uow(session)
        panel = await owed_panel(SimpleNamespace(uow=uow, config=CONFIG, user_id=ADMIN_ID))
        assert "«Эксклюзив 7»" in panel.text and "$2 CryptoBot" in panel.text
        buttons = [button.text for row in panel.rows for button in row]
        assert len([label for label in buttons if "Обработано" in label]) == 1

        paid = await uow.invoices.get(next(i for i, whose in invoices.items() if whose == GUEST))
        assert paid is not None and paid.order_id is not None  # the invoice knows what it gave
        screen = await bought_screen(uow, recording_bot(), paid)
        assert "Повторная оплата будет возвращена" in screen.text


@pytest.mark.parametrize(
    ("guests", "own", "late"), [(HELD, SOLD, GUEST), (SOLD, HELD, OWN), (HELD, HELD, GUEST)]
)
async def test_the_invoice_of_a_given_up_hold_can_still_be_paid(
    migrated: async_sessionmaker, guests: str, own: str, late: str
) -> None:
    guest_id, offer_id, invoices = await _both(migrated, guests, own)
    await _merge(migrated, guest_id)

    by_whose = {whose: invoice_id for invoice_id, whose in invoices.items()}
    assert await pay(migrated, by_whose[late]) is not None

    copies = await _copies(migrated, invoices)
    if (guests, own) == (HELD, HELD):  # the first money takes the copy the account still holds
        assert copies == {("released", None), (SOLD, late)}
        assert await pay(migrated, by_whose[OWN]) is not None
        late, copies = OWN, await _copies(migrated, invoices)
    paid = GUEST if late == OWN else OWN
    assert copies == {("released", None), (SOLD, paid), ("refund_due", late)}
    assert await _sold_and_left(migrated, offer_id) == (1, STOCK - 1)
    assert any("повторная оплата" in line for line in await _told(migrated))


async def test_a_payment_at_the_moment_of_the_move_is_owed_back(
    migrated: async_sessionmaker,
) -> None:
    guest_id, offer_id, invoices = await _both(migrated, HELD, SOLD)
    late = next(i for i, whose in invoices.items() if whose == GUEST)

    merged, given = await asyncio.wait_for(
        asyncio.gather(_merge(migrated, guest_id), pay(migrated, late)), 30
    )

    assert merged is Merged.MOVED and given is not None
    copies = await _copies(migrated, invoices)
    assert copies - {("released", None)} == {(SOLD, OWN), ("refund_due", GUEST)}
    assert await _sold_and_left(migrated, offer_id) == (1, STOCK - 1)


async def test_two_guests_who_paid_moved_at_once_leave_one_copy(
    migrated: async_sessionmaker,
) -> None:
    offer_id = await offer(migrated, stock=STOCK)
    guests = [await _guest(migrated) for _ in range(2)]
    invoices = {await _copy(migrated, guest, offer_id, SOLD): guest for guest in guests}

    merged = await asyncio.wait_for(
        asyncio.gather(*(_merge(migrated, guest) for guest in guests)), 30
    )

    assert merged == [Merged.MOVED, Merged.MOVED]
    copies = await _copies(migrated, invoices)
    assert sorted(status for status, _ in copies) == ["refund_due", SOLD]
    assert await _sold_and_left(migrated, offer_id) == (1, STOCK - 1)
