"""Tries bought from the player's account (services/games/tries_for_stars.py): the won and the given
stars pay the pack's own price, once for a request, and the tries are ordinary bought ones. What such
a purchase is not counted as: test_account_wager.py."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.shop import PromoCode, User
from shop_bot.services import suspicion, throttle
from tests.webapp.account_helpers import DONE, Buy, accounts, buyer
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")


@pytest.fixture
async def buy(web: TestClient, sessionmaker: async_sessionmaker) -> Buy:
    await open_game(sessionmaker)
    return buyer(web)


async def test_the_won_stars_buy_a_pack_at_once(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    await give(sessionmaker, stars=500, out=500)
    assert await buy(5, 122) == DONE
    assert await accounts(sessionmaker) == (5, 0, 0, 378)
    assert (await moves(sessionmaker))[-1] == ("tries", -122, 5)


async def test_the_stars_only_to_play_with_go_first(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """Old bought ones, if a player still has some: they can be spent on nothing else."""
    await give(sessionmaker, stars=640, out=600)
    assert await buy(1, 25) == DONE
    assert await accounts(sessionmaker) == (1, 0, 15, 600)
    assert await buy(5, 122) == DONE
    assert await accounts(sessionmaker) == (6, 0, 0, 493)


async def test_too_few_stars_buy_nothing_and_the_page_hears_why(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=121, out=121)
    had = await accounts(sessionmaker)
    status, body = await buy(5, 122)
    assert (status, body["error"], body["message"]) == (400, "no_stars", "Не хватает звёзд.")
    assert await accounts(sessionmaker) == had
    assert await moves(sessionmaker) == []


async def test_another_price_than_the_page_shows_takes_nothing(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=100)
    had = await accounts(sessionmaker)
    for shown in (24, 26, None):
        status, body = await buy(1, shown)
        assert (status, body["error"]) == (409, "price_changed")
    assert (await buy(7, 175))[0] == 400  # no such pack
    assert await accounts(sessionmaker) == had


@pytest.mark.parametrize(
    ("count", "price"),
    [
        *[(count, 25) for count in (0, -1, -5, 1.0, 1.5, "1", True, None, [1], 10**30)],
        *[(1, price) for price in (25.0, 25.5, "25", True, [25], -25, 0, 10**30)],
    ],
)
async def test_a_broken_request_takes_nothing(
    buy: Buy, sessionmaker: async_sessionmaker, count: object, price: object
) -> None:
    await give(sessionmaker, stars=100)
    had = await accounts(sessionmaker)
    assert (await buy(count, price))[0] in (400, 409)
    assert await accounts(sessionmaker) == had
    assert await moves(sessionmaker) == []


async def test_the_request_whose_answer_was_lost_is_paid_once(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The page asks again with the same request: the answer comes at once, nothing more is taken."""
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=500)
    for _ in range(3):
        assert await buy(5, 122, "the-same-req-1") == DONE
    assert await accounts(sessionmaker) == (5, 0, 0, 378)
    assert await moves(sessionmaker) == [("tries", -122, 5)]


async def test_a_request_is_its_players_own_and_has_a_name(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=500)
    assert (await buy(1, 25, "the-same-req-1"))[0] == 200
    status, body = await buy(1, 25, "the-same-req-1", PLAYER + 1)
    assert (status, body["message"]) == (400, "Этот запрос уже использован.")
    assert suspicion._seen[(suspicion.FOREIGN, PLAYER + 1)].count == 1  # the admins are told
    for bad in ("", "short", 12345678, "x" * 65):
        assert (await buy(1, 25, bad))[0] == 400
    assert (await accounts(sessionmaker))[3] == 475


async def test_the_players_discount_is_not_for_his_own_stars(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The page shows both prices; the stars pay the pack's own one, and the code stays unused."""
    await give(sessionmaker, stars=200)
    async with sessionmaker() as session:
        session.add(PromoCode(code="TRIES", percent=50, scopes=["game_tries"], active=True))
        user = await session.get(User, PLAYER)
        assert user is not None
        user.promo_code = "TRIES"
        await session.commit()
    state = await (await web.get("/api/state", headers=auth())).json()
    five = next(pack for pack in state["tries"]["packs"] if pack["count"] == 5)
    assert (five["stars"], five["wallet_stars"]) == (113, 122)
    assert (await buy(5, 113))[0] == 409
    assert (await buy(5, 122))[0] == 200
    assert (await accounts(sessionmaker))[3] == 78
    assert (await user_row(sessionmaker)).promo_code == "TRIES"


async def test_a_press_at_the_new_price_is_not_too_often(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=100)
    assert (await buy(1, 20))[0] == 409
    assert (await buy(1, 25))[0] == 200


async def test_a_second_tap_buys_nothing(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=100)
    assert (await buy(1, 25))[0] == 200
    assert (await buy(1, 25))[0] == 400
    assert (await accounts(sessionmaker))[3] == 75
