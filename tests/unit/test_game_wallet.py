"""Game stars bought with Telegram Stars: the pack's price and the settle path that credits them
exactly once, with a ledger row."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.repos.settings import DEFAULTS
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.fulfil import deliver
from shop_bot.services.games.wallet import KEY, PACKS_KEY, packs_of, quote
from shop_bot.services.purchases import KINDS
from shop_bot.services.stars_paid import PAID_REPLY, stars_paid
from tests.unit.stars_fakes import CONFIG, OWNER, payment, recording_bot, row, sent

OTHER = 91
pytestmark = pytest.mark.usefixtures("topup_on")
PACKS = (50, 100, 250, 500)  # as shipped; the owner edits them (tests/webapp/test_room_editor.py)


async def _invoice(maker: async_sessionmaker, stars: int) -> int:
    now = datetime.now(UTC).replace(tzinfo=None)
    async with maker() as session:
        uow = Uow(session)
        if await uow.users.get(OWNER) is None:
            uow.add(User(id=OWNER))
            await uow.flush()
        made = Invoice(
            user_id=OWNER,
            kind=KEY,
            item=stars,
            method="stars",
            cents=stars,
            stars=stars,
            expires_at=now + timedelta(hours=1),
        )
        await uow.invoices.add(made)
        made.external_id, made.pay_url = f"stars:{made.id}", "https://pay.test/link"
        await uow.commit()
        return made.id


async def _pay(maker: async_sessionmaker, invoice_id: int, charge: str, total: int) -> str:
    async with maker() as session:
        bot = recording_bot()
        return await stars_paid(
            Uow(session), bot, CONFIG, payment(f"inv-{invoice_id}", charge, total), OWNER
        )


def test_the_stars_are_a_payable_kind_with_the_next_free_code() -> None:
    assert KINDS[KEY].key == "game_stars" and tuple(packs_of(DEFAULTS[PACKS_KEY])) == PACKS
    assert len({kind.code for kind in KINDS.values()}) == len(KINDS)


@pytest.mark.parametrize("count", PACKS)
async def test_a_pack_costs_one_telegram_star_per_game_star(uow: Uow, count: int) -> None:
    payable = await quote(uow, count)
    assert (payable.kind, payable.item, payable.stars) == ("game_stars", count, count)
    assert payable.cents >= 1


@pytest.mark.parametrize("count", [10, 75, 1000, 10_000])
async def test_ones_own_amount_in_the_bounds_is_quoted_as_a_pack_is(uow: Uow, count: int) -> None:
    payable = await quote(uow, count)
    assert (payable.kind, payable.item, payable.stars) == ("game_stars", count, count)


@pytest.mark.parametrize("count", [0, 1, 9, 10_001, -50])
async def test_neither_a_pack_nor_in_the_bounds_is_refused(uow: Uow, count: int) -> None:
    with pytest.raises(Notice, match="Выбери пакет"):
        await quote(uow, count)


async def test_a_settled_payment_credits_the_stars_once_with_a_ledger_row(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _invoice(sessionmaker, 250)
    assert await _pay(sessionmaker, invoice_id, "ch-1", 250) == PAID_REPLY
    assert await _pay(sessionmaker, invoice_id, "ch-1", 250) == PAID_REPLY  # redelivered
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        moves = list(await session.scalars(select(StarMove)))
    assert user is not None and user.game_stars == 250
    assert [(m.user_id, m.kind, m.amount, m.ref) for m in moves] == [
        (OWNER, "topup", 250, invoice_id)
    ]
    done = await row(sessionmaker, invoice_id)
    assert done.status == "delivered" and done.order_id is None


async def test_a_wrong_amount_credits_nothing(sessionmaker: async_sessionmaker) -> None:
    invoice_id = await _invoice(sessionmaker, 100)
    assert await _pay(sessionmaker, invoice_id, "ch-2", 50) != PAID_REPLY
    async with sessionmaker() as session:
        user = await session.get(User, OWNER)
        assert user is not None and user.game_stars == 0
        assert list(await session.scalars(select(StarMove))) == []


async def test_the_buyer_is_told_the_stars_arrived(sessionmaker: async_sessionmaker) -> None:
    invoice_id = await _invoice(sessionmaker, 50)
    bot = recording_bot()
    async with sessionmaker() as session:
        await stars_paid(Uow(session), bot, CONFIG, payment(f"inv-{invoice_id}", "ch-3", 50), OWNER)
    [text] = sent(bot, OWNER)
    assert "Звёзд на счёте: 50" in text


async def test_the_ledger_never_lets_a_spend_go_below_zero(uow: Uow) -> None:
    uow.add(User(id=OTHER, game_stars=10))
    await uow.commit()
    assert await uow.wallet.change(OTHER, -11, "spin") is None
    move = await uow.wallet.change(OTHER, -10, "spin", 5)
    user = await uow.users.get(OTHER)
    assert move is not None and move.ref == 5 and user is not None and user.game_stars == 0


async def test_stars_for_a_player_who_is_gone_keep_the_invoice_paid(
    sessionmaker: async_sessionmaker,
) -> None:
    invoice_id = await _invoice(sessionmaker, 50)
    async with sessionmaker() as session:
        gone = update(Invoice).where(Invoice.id == invoice_id).values(user_id=424242)
        await session.execute(gone.values(status="paid"))  # paid by a player since deleted
        await session.commit()
    async with sessionmaker() as session:
        with pytest.raises(Notice, match="Игровой счёт не найден"):
            await deliver(Uow(session), invoice_id)
    assert (await row(sessionmaker, invoice_id)).status == "paid"  # the owner is told, it retries
    async with sessionmaker() as session:
        assert list(await session.scalars(select(StarMove))) == []
