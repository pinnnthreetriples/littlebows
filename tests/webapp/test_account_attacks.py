"""Attempts to get more from the account than it holds: presses at once, stars that are taken out, played
or given back meanwhile. The database is a file with a connection for each request, as on the server."""

import asyncio
from collections import Counter

import pytest
from aiogram import Bot
from aiogram.types import RefundedPayment
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.room import Payout, TryKeyMove
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_refund import stars_refunded
from tests.webapp.account_helpers import DONE, Buy, accounts, buyer, counted, money_pack, played
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import give, moves, play, user_row
from tests.webapp.withdraw_helpers import DAYS, take, wager_once, window

pytestmark = pytest.mark.usefixtures("new_game_on")
TURNS = 6  # a race is not lost at the first try


@pytest.fixture
async def buy(web: TestClient, sessionmaker: async_sessionmaker) -> Buy:
    await open_game(sessionmaker)
    return buyer(web)


async def _agrees(maker: async_sessionmaker) -> None:
    """No balance below zero, no more to take out than there is, and the ledgers tell the same."""
    row = await user_row(maker)
    assert 0 <= row.game_stars_out <= row.game_stars
    assert 0 <= row.account_tries <= row.game_tries
    async with maker() as session:
        kept = select(func.coalesce(func.sum(TryKeyMove.amount), 0)).where(
            TryKeyMove.user_id == PLAYER, TryKeyMove.what == "bought"
        )
        assert await session.scalar(kept) == row.game_tries


async def test_five_purchases_at_once_with_the_stars_of_one(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    for turn in range(1, TURNS):
        await give(sessionmaker, stars=30, tries=(0, turn - 1))
        answers = await asyncio.gather(*(buy(1, 25) for _ in range(5)))
        errors = Counter(body.get("error", "done") for _, body in answers)
        assert errors == {"done": 1, "no_stars": 4}
        assert await accounts(sessionmaker) == (turn, 0, 0, 5)
        await _agrees(sessionmaker)
    assert await moves(sessionmaker) == [("tries", -25, 1)] * (TURNS - 1)


async def test_one_request_sent_five_times_at_once(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=1000)
    answers = await asyncio.gather(*(buy(5, 122, "the-same-req-1") for _ in range(5)))
    assert answers == [DONE] * 5
    assert await accounts(sessionmaker) == (5, 0, 0, 878)
    assert await moves(sessionmaker) == [("tries", -122, 5)]


async def test_one_request_asked_for_another_pack_buys_only_the_first(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=1000)
    assert await buy(1, 25, "the-same-req-1") == DONE
    assert await buy(25, 588, "the-same-req-1") == DONE  # the answer of the purchase it made
    assert await accounts(sessionmaker) == (1, 0, 0, 975)


async def test_a_purchase_and_the_way_out_at_once(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The stars leave once: as tries or as a withdrawal of what is left."""
    await wager_once(sessionmaker)
    async with sessionmaker() as session:
        await Uow(session).settings.set("withdraw_require_deposit", "0")
        await Uow(session).settings.set("withdraw_wager_x", "0")
        await session.commit()
    for turn in range(TURNS):
        await give(sessionmaker, stars=510)
        await window(sessionmaker, DAYS + 1)
        async with sessionmaker() as session:
            had = await session.scalar(select(func.coalesce(func.sum(Payout.amount), 0)))
        ways = [buy(1, 25), take(web, f"wd-req-{turn:05}")]
        await asyncio.gather(*(ways if turn % 2 else reversed(ways)))
        async with sessionmaker() as session:
            out = await session.scalar(select(func.coalesce(func.sum(Payout.amount), 0))) - had
        tries, _, to_play, left = await accounts(sessionmaker)
        assert (tries, to_play, left, out) in [(1, 0, 485, 0), (0, 0, 0, 510)]


async def test_a_purchase_and_a_play_at_once(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Neither the last try nor the last stars are spent by both."""
    game_id, tier_id = await _wheel(sessionmaker)
    await play(web, game_id, tier_id, "free-play-01")  # the day's free one is not at stake
    for turn in range(TURNS):
        await give(sessionmaker, stars=25, tries=(0, 1))
        name = f"race-play-{turn:04}"
        answers = await asyncio.gather(
            buy(1, 25), *(play(web, game_id, tier_id, f"{name}-{n}") for n in range(3))
        )
        made = sum(resp.status == 200 for resp in answers[1:])
        assert answers[0] == DONE
        tries, _, to_play, left = await accounts(sessionmaker)
        assert (made + tries, to_play, left) == (2, 0, 0)


async def _wheel(maker: async_sessionmaker) -> tuple[int, int]:
    """The wheel with nothing but videos to win: no try comes back."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set("game_streak_bonus_enabled", "0")
        await uow.commit()
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        return game.id, (await uow.games.main_tier()).id


async def test_stars_back_from_a_rejected_withdrawal_buy_again_once(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("withdraw_require_deposit", "0")
        await Uow(session).settings.set("withdraw_wager_x", "0")
        await session.commit()
    await give(sessionmaker, stars=622)
    assert await buy(5, 122) == DONE
    await window(sessionmaker, DAYS + 1)
    assert (await take(web)).status == 200
    assert (await buy(1, 25))[1]["error"] == "no_stars"  # they are on their way out
    async with sessionmaker() as session:
        uow = Uow(session)
        for _ in range(2):  # the second press of the admin finds nothing to return
            await uow.wallet.reject_payout(1, utc_now(), refund=True)
        await uow.commit()
    assert await accounts(sessionmaker) == (5, 0, 0, 500)
    assert await buy(5, 122) == DONE
    assert await accounts(sessionmaker) == (10, 0, 0, 378)
    kinds = [(kind, amount) for kind, amount, _ in await moves(sessionmaker)]
    assert kinds == [("tries", -122), ("withdraw", -500), ("wd_back", 500), ("tries", -122)]


async def _refund(
    maker: async_sessionmaker, bot: Bot, config: Settings, invoice: int, stars: int
) -> User:
    back = RefundedPayment(
        currency="XTR",
        total_amount=stars,
        invoice_payload=f"inv-{invoice}",
        telegram_payment_charge_id="ch-1",
    )
    async with maker() as session:
        await stars_refunded(Uow(session), bot, config, back)
    return await user_row(maker)


async def test_a_refund_takes_the_same_number_of_tries_whatever_bought_them(
    buy: Buy, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    """Money, account, refund: the tries played on the money are paid back with those of the account, so
    nobody is banned, and nothing the money had opened stays open."""
    await give(sessionmaker, stars=122)
    invoice = await money_pack(sessionmaker, 5, 125)
    assert await buy(5, 122) == DONE
    await played(sessionmaker, 5)
    assert await counted(sessionmaker) == (125, 125, 125)
    row = await _refund(sessionmaker, bot, config, invoice, 125)
    assert (row.game_tries, row.account_tries, row.account_stars) == (0, 0, 0)
    assert (row.banned, row.game_stars) == (False, 0)
    assert await counted(sessionmaker) == (0, 0, 0)


async def test_a_refund_of_more_than_is_left_bans_as_before(
    buy: Buy, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await give(sessionmaker, stars=25)
    invoice = await money_pack(sessionmaker, 5, 125)
    assert await buy(1, 25) == DONE
    await played(sessionmaker, 5)
    row = await _refund(sessionmaker, bot, config, invoice, 125)
    assert (row.game_tries, row.account_tries, row.banned) == (0, 0, True)
    assert (await buy(1, 25))[0] == 403


async def test_a_refund_leaves_the_rest_of_the_account_s_tries(
    buy: Buy, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await give(sessionmaker, stars=122)
    invoice = await money_pack(sessionmaker, 5, 125)
    assert await buy(5, 122) == DONE
    await played(sessionmaker, 2)
    row = await _refund(sessionmaker, bot, config, invoice, 125)
    assert (row.game_tries, row.account_tries, row.account_stars) == (3, 3, 73)
    assert not row.banned


async def test_the_price_that_changed_meanwhile_takes_nothing(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=100)
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", "20")
        await session.commit()
    status, body = await buy(1, 25)  # cheaper now: still not what the player agreed to
    assert (status, body["error"]) == (409, "price_changed")
    assert await buy(1, 20) == DONE
    assert (await accounts(sessionmaker))[3] == 80


async def test_the_way_out_opened_by_won_stars_alone_stays_shut(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """A thousand stars won for free, all of them spent on tries and played, and won again."""
    await give(sessionmaker, stars=1176)
    assert await buy(25, 588) == DONE
    assert await buy(25, 588) == DONE
    await played(sessionmaker, 50)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.change(PLAYER, 1000, "reelwin", 1)
        await uow.session.execute(update(User).values(bonus_tries=0))
        await uow.commit()
    await window(sessionmaker, DAYS + 1)
    answer = await take(web)
    assert (answer.status, (await answer.json())["error"]) == (400, "deposit_required")
