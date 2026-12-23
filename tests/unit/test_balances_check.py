"""The daily comparison of the players' star balances with their ledger."""

from datetime import timedelta

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.db.models.web_chat import WebGuest
from shop_bot.repos.uow import Uow
from shop_bot.services import payments_check, web_guests
from shop_bot.services.payments_check import STARS_MOVE_SINCE
from shop_bot.services.web_guests import Merged
from tests.unit.payments_check_fakes import DAY, STARS_TOKEN, Shop
from tests.unit.stars_fakes import OWNER, PAYER

GUEST = 10**15


@pytest.fixture
def shop(sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch) -> Shop:
    return Shop(sessionmaker, monkeypatch)


async def _balance(shop: Shop, stars: int) -> None:
    async with shop.maker() as session:
        await session.execute(update(User).where(User.id == OWNER).values(game_stars=stars))
        await session.commit()


async def test_a_balance_off_by_one_star_is_told_once(shop: Shop) -> None:
    await shop.add(
        User(id=OWNER, game_stars=99),
        User(id=PAYER, game_stars=30),
        User(id=3),
        StarMove(user_id=OWNER, amount=150, kind="topup"),
        StarMove(user_id=OWNER, amount=-50, kind="spin"),
        StarMove(user_id=PAYER, amount=30, kind="win"),
    )
    await shop.check()
    [message] = shop.told
    assert "расхождений — 1." in message
    assert f"Баланс игрока id {OWNER}: на счёте 99 ⭐, по истории 100 ⭐" in message
    await shop.check(DAY)
    assert len(shop.told) == 1


async def test_a_difference_that_changed_or_came_back_is_told_again(shop: Shop) -> None:
    await shop.add(User(id=OWNER, game_stars=5))  # stars and no ledger at all
    await shop.check()
    await _balance(shop, 7)
    await shop.check(DAY)
    first, second = shop.told
    assert "на счёте 5 ⭐, по истории 0 ⭐" in first and "на счёте 7 ⭐" in second
    await _balance(shop, 0)
    await shop.check(DAY)
    assert len(shop.told) == 2
    await _balance(shop, 7)
    await shop.check(DAY)
    assert len(shop.told) == 3


async def test_the_balances_are_checked_while_telegram_is_down(shop: Shop) -> None:
    shop.telegram.down.add(STARS_TOKEN)
    await shop.add(User(id=OWNER, game_stars=5))
    await shop.check()
    assert len(shop.told) == 1


async def test_a_merged_guest_is_not_told(shop: Shop) -> None:
    async with shop.maker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        uow.add(User(id=OWNER))
        await uow.flush()
        await uow.wallet.change(OWNER, 10, "topup")
        await uow.wallet.change(guest_id, 40, "win")
        assert await web_guests.merge(uow, guest_id, OWNER) is Merged.MOVED
        await uow.commit()
    await shop.check()
    assert shop.told == []


async def test_a_guest_merged_before_the_stars_moved_is_known(shop: Shop) -> None:
    """The ledger came and the stars did not: only what happens after that is told."""
    before = STARS_MOVE_SINCE - timedelta(days=2)
    await shop.add(
        User(id=OWNER, game_stars=0),
        StarMove(user_id=OWNER, amount=40, kind="win"),
        WebGuest(id=GUEST, merged_into=OWNER, created_at=before, merged_at=before),
    )
    await shop.check()
    await shop.check(DAY)
    assert shop.told == []
    await _balance(shop, 1)
    await shop.check(DAY)
    assert len(shop.told) == 1 and "на счёте 1 ⭐, по истории 40 ⭐" in shop.told[0]


async def test_a_later_merge_excuses_nothing(shop: Shop) -> None:
    await shop.add(
        User(id=OWNER, game_stars=0),
        StarMove(user_id=OWNER, amount=40, kind="win"),
        WebGuest(id=GUEST, merged_into=OWNER, merged_at=STARS_MOVE_SINCE, created_at=STARS_MOVE_SINCE),
    )  # fmt: skip
    await shop.check()
    assert len(shop.told) == 1


@pytest.mark.parametrize("raw", ["broken", "[]", '{"day": "2026-12-25"}', "null"])
async def test_a_damaged_memory_reads_as_an_empty_one(shop: Shop, raw: str) -> None:
    await shop.set(payments_check.KEY, raw)
    await shop.add(User(id=OWNER, game_stars=5))
    await shop.check()
    assert len(shop.told) == 1
