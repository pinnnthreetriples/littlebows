"""What a purchase from the account is not: neither a deposit nor stars played for a withdrawal nor
stars spent for the home's gifts. It is won stars going round, and only money and what was played for
it count there (repos/antifraud.py, repos/gifts.py)."""

from datetime import datetime

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.games import profile
from tests.webapp.account_helpers import (
    DONE,
    Buy,
    accounts,
    buyer,
    counted,
    money_pack,
    played,
)
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give
from tests.webapp.withdraw_helpers import state, take

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture
async def buy(web: TestClient, sessionmaker: async_sessionmaker) -> Buy:
    await open_game(sessionmaker)
    return buyer(web)


async def test_it_is_not_a_deposit_and_plays_nothing_off(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """One try bought with money opened the way out by itself, once the won stars had bought tries."""
    await give(sessionmaker, stars=2000)
    await money_pack(sessionmaker, 1, 25)
    before = await state(web)
    for _ in range(2):
        assert await buy(25, 588) == DONE
    assert await counted(sessionmaker) == (25, 0, 0)
    after = await state(web)
    assert (before["wager_left"], after["wager_left"]) == (1000, 1000)  # 2 × minimum withdrawal
    assert (await take(web)).status == 400


async def test_it_is_not_spent_for_the_gifts(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=2000)
    assert await buy(25, 588) == DONE
    assert await buy(25, 588) == DONE
    gifts = (await (await web.get("/api/state", headers=auth())).json())["gifts"]
    assert gifts["spent"] == 0
    assert "ready" not in str(gifts)
    await played(sessionmaker, 50)
    assert await counted(sessionmaker) == (0, 0, 0)


async def test_the_tries_of_the_money_go_first(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    """Five for money, five from the account: five plays close the first ones, five more add nothing."""
    await give(sessionmaker, stars=122)
    await money_pack(sessionmaker, 5, 125)
    assert await buy(5, 122) == DONE
    await played(sessionmaker, 3)
    assert await counted(sessionmaker) == (125, 75, 75)
    await played(sessionmaker, 7)
    assert await counted(sessionmaker) == (125, 125, 125)


async def test_what_was_played_from_the_account_does_not_pay_off_a_later_pack(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """Otherwise the plays go first and the money comes for a minute: a pack bought after them would
    count as played at once, and its tries, still there, could be taken back with a refund."""
    await give(sessionmaker, stars=122)
    assert await buy(5, 122) == DONE
    await played(sessionmaker, 5)
    await money_pack(sessionmaker, 5, 125)
    assert await counted(sessionmaker) == (125, 0, 0)
    await played(sessionmaker, 5)
    assert await counted(sessionmaker) == (125, 125, 125)


async def test_tries_paid_for_videos_before_a_pack_do_not_pay_it_off_either(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=122)
    assert await buy(5, 122) == DONE
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.users.take_tries(PLAYER, 5, kind="video", ref=1) is not None
        await uow.commit()
        plain = await uow.antifraud.activity(PLAYER)
    assert plain.wagered_stars == 0
    await money_pack(sessionmaker, 5, 125)
    assert (await counted(sessionmaker))[1] == 0


async def test_earlier_prize_tries_do_not_retroactively_count_toward_a_later_pack(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """Three prize tries played before a new money pack never retroactively count toward its wager."""
    del buy
    await money_pack(sessionmaker, 5, 125)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_tries(PLAYER, 3, bonus=False, kind="prize", ref=1)
        await uow.commit()
    await played(sessionmaker, 8)
    await money_pack(sessionmaker, 5, 125, charge="ch-2")
    assert await counted(sessionmaker) == (250, 125, 125)
    await played(sessionmaker, 5)
    assert await counted(sessionmaker) == (250, 250, 250)


async def test_discounted_pack_counts_strictly_paid_stars_for_wager_and_withdrawal(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """100-pack paid 1800 ★ (off=10) wagered 100 tries gives 1800 ★ wagered and 900 ★ max at ×2."""
    del buy
    await give(sessionmaker, stars=1200)
    await money_pack(sessionmaker, 100, 1800, off=10)
    await played(sessionmaker, 100)
    assert await counted(sessionmaker) == (1800, 1800, 1800)
    assert (await state(web))["available"] == 900
    resp = await take(web, "disc-pack-001")
    body = await resp.json()
    assert resp.status == 200 and (body["amount"], body["stars_out"]) == (900, 300)


async def test_going_round_changes_nothing(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    """Won, bought, played, won again: however long, no deposit, no wager, no gift grows."""
    await give(sessionmaker, stars=122)
    await money_pack(sessionmaker, 1, 25)
    await played(sessionmaker, 1)
    start = await counted(sessionmaker)
    assert start == (25, 25, 25)
    for _ in range(8):
        assert await buy(5, 122) == DONE
        await played(sessionmaker, 5)
        async with sessionmaker() as session:
            uow = Uow(session)
            assert await uow.wallet.change(PLAYER, 122, "reelwin", 1) is not None
            await uow.commit()
        assert await counted(sessionmaker) == start
    assert await accounts(sessionmaker) == (0, 0, 0, 122)


async def test_the_old_stars_to_play_with_are_no_exception(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """They were paid for once, when they were bought: as a deposit, and played by nothing yet."""
    await give(sessionmaker, stars=122, out=0)
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=122, kind="topup", ref=1))
        await session.commit()
    assert await buy(5, 122) == DONE
    assert await counted(sessionmaker) == (122, 0, 0)


async def test_a_purchase_long_ago_counts_the_same(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=122)
    assert await buy(5, 122) == DONE
    async with sessionmaker() as session:
        await session.execute(update(StarMove).values(created_at=datetime(2026, 1, 1)))
        await session.commit()
    await played(sessionmaker, 5, minutes_ago=5)
    await money_pack(sessionmaker, 5, 125)
    assert await counted(sessionmaker) == (125, 0, 0)


async def test_plays_between_mark_paid_and_deliver_do_not_count_toward_new_pack(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """A bought try played between fulfil.mark_paid() and fulfil.deliver() must not retroactively
    count toward the newly delivered money pack."""
    del buy
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.add_tries(PLAYER, 1, bonus=False, kind="prize", ref=1)
        invoice = Invoice(
            user_id=PLAYER,
            kind="game_tries",
            item=100,
            method="stars",
            status="pending",
            cents=0,
            stars=1800,
            discount_pct=10,
        )
        uow.add(invoice)
        await uow.flush()
        assert await fulfil.mark_paid(uow, invoice.id, "ch-split")
        await uow.commit()
        invoice_id = invoice.id
    await played(sessionmaker, 1)
    async with sessionmaker() as session:
        assert await fulfil.deliver(Uow(session), invoice_id) is not None
    assert (await accounts(sessionmaker))[0] == 100
    assert await counted(sessionmaker) == (1800, 0, 0)


async def test_discounted_pack_reports_exact_remaining_tries_at_every_step(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """100-pack for 1800 ★ (base price 20 ★, min 500 ★, ×2): reports exact 56 -> 6 -> 1 -> 0 tries
    in /api/state, POST /api/withdraw refusal, and profile.withdrawal."""
    del buy
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("game_try_price_stars", "20")
        await uow.commit()
    await give(sessionmaker, stars=1200)
    await money_pack(sessionmaker, 100, 1800, off=10, charge="ch-exact")
    for step, want_left, want_tries, want_avail in (
        (0, 1000, 56, 0),
        (50, 100, 6, 0),
        (5, 10, 1, 0),
        (1, 0, 0, 504),
    ):
        if step:
            await played(sessionmaker, step)
        wd = await state(web)
        assert (wd["wager_left"], wd["wager_tries"], wd["available"]) == (
            want_left,
            want_tries,
            want_avail,
        )
        async with sessionmaker() as session:
            prof = await profile.withdrawal(Uow(session), PLAYER)
        assert prof is not None and prof.tries_left == want_tries
        if want_tries:
            resp = await take(web, f"exact-step-{want_tries}")
            assert resp.status == 400 and f" {want_tries} " in (await resp.json())["message"]
