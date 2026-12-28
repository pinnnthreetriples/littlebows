"""The daily comparison of the players' balances (stars, keys, tries) with their ledgers."""

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Setting
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import StarMove, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services import payments_check, web_guests
from shop_bot.services.web_guests import Merged
from tests.unit.payments_check_fakes import DAY, STARS_TOKEN, Shop
from tests.unit.stars_fakes import OWNER, PAYER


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
        User(id=PAYER, game_stars=30, game_stars_out=30),
        User(id=3),  # never had a star
        User(id=4),  # had some and spent them all
        StarMove(user_id=OWNER, amount=150, kind="topup"),
        StarMove(user_id=OWNER, amount=-50, kind="spin"),
        StarMove(user_id=PAYER, amount=30, kind="win"),
        StarMove(user_id=4, amount=25, kind="topup"),
        StarMove(user_id=4, amount=-25, kind="spin"),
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


async def test_stars_that_should_be_taken_out_and_cannot_are_told(shop: Shop) -> None:
    """Of the stars the games give every one can be taken out: a gap means a wrong move of the second
    account. The bought ones are only to play with, and what is left of them the ledger does not tell."""
    await shop.add(
        User(id=OWNER, game_stars=60, game_stars_out=50),
        User(id=PAYER, game_stars=70, game_stars_out=30),  # bought some: a gap is right
        User(id=3, game_stars=25, game_stars_out=25),
        User(id=4, game_stars=9),  # wrong altogether: one line about it, not two
        StarMove(user_id=OWNER, amount=182, kind="reelwin"),
        StarMove(user_id=OWNER, amount=-122, kind="tries"),
        StarMove(user_id=PAYER, amount=100, kind="topup"),
        StarMove(user_id=PAYER, amount=-30, kind="spin"),
        StarMove(user_id=3, amount=50, kind="streak"),
        StarMove(user_id=3, amount=-25, kind="tries"),
    )
    await shop.check()
    [message] = shop.told
    assert "расхождений — 2." in message
    assert f"Баланс игрока id {OWNER}: на счёте 60 ⭐, а вывести можно 50 ⭐" in message
    assert "Баланс игрока id 4: на счёте 9 ⭐, по истории 0 ⭐" in message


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


@pytest.mark.parametrize("raw", ["broken", "[]", '{"day": "2026-12-25"}', "null"])
async def test_a_damaged_memory_reads_as_an_empty_one(shop: Shop, raw: str) -> None:
    await shop.add(Setting(key=payments_check.KEY, value=raw), User(id=OWNER, game_stars=5))
    await shop.check()
    assert len(shop.told) == 1


async def test_keys_and_tries_off_their_ledger_are_told_once_apart_from_the_stars(
    shop: Shop,
) -> None:
    await shop.add(
        User(id=OWNER, game_stars=5, game_keys=2, game_tries=3, bonus_tries=4),
        User(id=PAYER, game_keys=1, game_tries=1, bonus_tries=1),  # all right
        TryKeyMove(user_id=OWNER, what="key", amount=3, kind="deck"),
        TryKeyMove(user_id=OWNER, what="bonus", amount=4, kind="admin"),
        *(
            TryKeyMove(user_id=PAYER, what=what, amount=1, kind="opening")
            for what in ("key", "bought", "bonus")
        ),
    )
    await shop.check()
    [message] = shop.told
    assert "расхождений — 3." in message
    assert f"Баланс игрока id {OWNER}: на счёте 5 ⭐, по истории 0 ⭐" in message
    assert f"Баланс игрока id {OWNER}, ключи: на счёте 2, по истории 3" in message
    assert f"Баланс игрока id {OWNER}, купленные попытки: на счёте 3, по истории 0" in message
    await shop.check(DAY)
    assert len(shop.told) == 1  # each is remembered under a key of its own
    async with shop.maker() as session:
        await session.execute(update(User).where(User.id == OWNER).values(game_keys=1))
        await session.commit()
    await shop.check(DAY)
    assert len(shop.told) == 2 and "расхождений — 1." in shop.told[1]
    assert "ключи: на счёте 1, по истории 3" in shop.told[1]


@pytest.mark.parametrize("played", [True, False])
async def test_keys_and_tries_of_a_merged_guest_are_not_told(shop: Shop, played: bool) -> None:
    async with shop.maker() as session:
        uow = Uow(session)
        guest_id = await web_guests.new_guest(uow)
        uow.add(User(id=OWNER))
        if played:  # then the guest's won tries do not come along
            uow.add(GamePlay(user_id=OWNER, game_id=1, free=False, request_id="r"))
        await uow.flush()
        for user_id in (OWNER, guest_id):
            await uow.wallet.add_keys(user_id, 2, kind="deck")
            await uow.users.add_tries(user_id, 3, bonus=False, kind="buy")
            await uow.users.add_tries(user_id, 4, bonus=True, kind="prize")
        assert await web_guests.merge(uow, guest_id, OWNER) is Merged.MOVED
        await uow.commit()
        user = await uow.users.get(OWNER)
        assert user is not None and user.bonus_tries == (4 if played else 8)
    await shop.check()
    assert shop.told == []
