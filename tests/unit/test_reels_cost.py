"""What the spins of «Барабаны» are counted to have cost when the tries were really paid for, one pack
after another: the fund of the big prizes and the owner's numbers are made of it."""

import asyncio
from datetime import UTC, datetime, timedelta
from random import Random

import pytest
from aiogram.types import RefundedPayment
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.reels import ReelSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game, tries, tries_for_stars
from shop_bot.services.games.reels import fund
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.services.lifetime import utc_now
from shop_bot.services.payables import own_price
from shop_bot.services.seed_reels import prizes as seeded
from shop_bot.services.stars_paid import stars_paid
from shop_bot.services.stars_refund import stars_refunded
from tests.reels_setup import USER, no_prizes, prize, run, setup
from tests.unit.stars_fakes import CONFIG, payment, recording_bot

SETTINGS = (
    (new_game.SWITCH, "1"),
    (SWITCH, "1"),
    (fund.BIG_STARS, "500"),
    (fund.FUND_PCT, "50"),
    ("reels_gears_enabled", "0"),
)


@pytest.fixture(autouse=True)
def own_lock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(spin_module, "buy_lock", asyncio.Lock())


async def _shop(maker: async_sessionmaker, **user: int) -> None:
    """An open game that pays nothing, and the day's free try spent."""
    async with maker() as session:
        uow = Uow(session)
        await setup(uow, prize("empty", 0), **user)
        for key, value in SETTINGS:
            await uow.settings.set(key, value)
        await uow.commit()
    await _spin(maker, "free-0001")


async def _spin(maker: async_sessionmaker, request_id: str, **kwargs: object) -> int:
    """Spins once; what the spin is counted to have cost."""
    async with maker() as session:
        await run(Uow(session), request_id, **{"admin": False, "now": utc_now(), **kwargs})
    async with maker() as session:
        latest = select(ReelSpin.cost).order_by(ReelSpin.play_id.desc()).limit(1)
        return int(await session.scalar(latest) or 0)


async def _spins(maker: async_sessionmaker, name: str, times: int) -> int:
    return sum([await _spin(maker, f"{name}-{n:04}") for n in range(times)])


async def _invoice(maker: async_sessionmaker, count: int) -> tuple[int, int]:
    """A pack asked for and not paid yet: (invoice, its stars)."""
    until = datetime.now(UTC).replace(tzinfo=None) + timedelta(hours=1)
    async with maker() as session:
        uow = Uow(session)
        price = own_price(await tries.quote(uow, count))
        invoice = Invoice(
            user_id=USER,
            kind="game_tries",
            item=count,
            method="stars",
            cents=price.cents,
            stars=price.stars,
            discount_pct=price.percent,
            expires_at=until,
        )
        await uow.invoices.add(invoice)
        invoice.external_id, invoice.pay_url = f"stars:{invoice.id}", "x"
        await uow.commit()
        return invoice.id, price.stars


async def _pay(maker: async_sessionmaker, number: int, stars: int, charge: str) -> None:
    async with maker() as session:
        paid = payment(f"inv-{number}", charge, stars)
        await stars_paid(Uow(session), recording_bot(), CONFIG, paid, USER)


async def _pack(maker: async_sessionmaker, count: int, charge: str) -> tuple[int, int]:
    """A pack bought for real stars: (invoice, stars paid)."""
    number, stars = await _invoice(maker, count)
    await _pay(maker, number, stars, charge)
    return number, stars


async def _refund(maker: async_sessionmaker, number: int, charge: str, stars: int) -> None:
    back = RefundedPayment(
        currency="XTR",
        total_amount=stars,
        invoice_payload=f"inv-{number}",
        telegram_payment_charge_id=charge,
    )
    async with maker() as session:
        await stars_refunded(Uow(session), recording_bot(), CONFIG, back)


async def _fund(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return await fund.raw(Uow(session))


async def _user(maker: async_sessionmaker) -> User:
    async with maker() as session:
        user = await session.get(User, USER)
        assert user is not None
        return user


async def test_a_pack_spent_in_the_reels_is_counted_once(filedb: async_sessionmaker) -> None:
    await _shop(filedb)
    _, stars = await _pack(filedb, 100, "charge-1")
    assert await _spins(filedb, "pack", 100) == stars == 2250
    assert await _fund(filedb) == 1125


async def test_an_older_invoice_paid_later_goes_after_the_pack_paid_first(
    filedb: async_sessionmaker,
) -> None:
    await _shop(filedb)
    older, much = await _invoice(filedb, 10)
    younger, little = await _invoice(filedb, 5)
    await _pay(filedb, younger, little, "charge-a")
    assert await _spins(filedb, "first", 5) == little
    await _pay(filedb, older, much, "charge-b")
    async with filedb() as session:
        assert await Uow(session).gifts.spent(USER) == little
        packs = (await Uow(session).antifraud.activity(USER)).packs
    assert [(stars, count) for stars, count, _ in packs] == [(little, 5), (much, 10)]
    assert await _spins(filedb, "second", 10) == much


async def test_a_refunded_pack_leaves_the_fund(filedb: async_sessionmaker) -> None:
    await _shop(filedb)
    number, stars = await _pack(filedb, 100, "charge-3")
    await _spins(filedb, "back", 100)
    await _refund(filedb, number, "charge-3", stars)
    assert await _fund(filedb) == 0


async def test_a_refund_takes_only_the_price_of_its_own_pack(filedb: async_sessionmaker) -> None:
    await _shop(filedb)
    _, kept = await _pack(filedb, 5, "charge-6")
    await _spins(filedb, "kept", 5)
    number, stars = await _pack(filedb, 10, "charge-7")
    assert await _spins(filedb, "half", 5) == stars / 2
    await _refund(filedb, number, "charge-7", stars)
    assert await _fund(filedb) == kept // 2


async def test_a_try_bought_with_game_stars_adds_nothing(filedb: async_sessionmaker) -> None:
    await _shop(filedb, game_stars=25)
    async with filedb() as session:
        await tries_for_stars.buy(Uow(session), USER, 1, 25, "buy-req-01")
    assert await _spin(filedb, "star-0002") == 0


async def test_a_pack_after_star_tries_reaches_the_fund(filedb: async_sessionmaker) -> None:
    await _shop(filedb, game_stars=122)
    async with filedb() as session:
        await tries_for_stars.buy(Uow(session), USER, 5, 122, "buy-req-03")
    assert await _spins(filedb, "early", 5) == 0
    _, stars = await _pack(filedb, 5, "charge-5")
    assert await _spins(filedb, "later", 5) == stars


@pytest.mark.parametrize(("count", "times"), [(1, 25), (10, 4)])
async def test_what_a_regular_buyer_pays_is_counted(
    filedb: async_sessionmaker, count: int, times: int
) -> None:
    """The odds the game starts with, the same small pack again and again, each played to the end with
    the tries it wins. All that was paid went into «Барабаны» and nowhere else."""
    await _shop(filedb)
    async with filedb() as session:
        uow = Uow(session)
        await no_prizes(uow)
        uow.session.add_all(seeded())
        await uow.commit()
    rng, paid, number = Random(7), 0, 0  # noqa: S311
    for turn in range(times):
        paid += (await _pack(filedb, count, f"regular-{turn}"))[1]
        while (await _user(filedb)).tries_balance:
            number += 1
            async with filedb() as session:
                name = f"regular-{number:05}"
                await spin_module.spin(Uow(session), USER, name, utc_now(), rng, tz=UTC)
    async with filedb() as session:
        cost, _won = await Uow(session).reels.spins.money("bought")
    assert number > count * times  # won tries were played too
    assert cost == paid


async def test_never_more_than_was_paid_in_all(filedb: async_sessionmaker) -> None:
    """Which of his tries a player spent is not kept, so the price may stand at another of his spins; all of
    them never cost more than he paid for tries, whatever these were spent on."""
    await _shop(filedb, game_stars=1000)
    paid = 0
    for turn in range(3):
        _, stars = await _pack(filedb, 5, f"mixed-{turn}")
        paid += stars
        async with filedb() as session:
            await tries_for_stars.buy(Uow(session), USER, 5, 122, f"mixed-req-{turn}")
        async with filedb() as session:
            uow = Uow(session)
            await uow.users.take_tries(USER, 3, kind="video", ref=1)
            await uow.commit()
        await _spins(filedb, f"mix{turn}", 7)
    async with filedb() as session:
        cost = await session.scalar(select(func.sum(ReelSpin.cost)))
    assert cost is not None
    assert cost <= paid
