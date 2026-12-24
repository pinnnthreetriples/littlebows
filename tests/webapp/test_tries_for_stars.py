"""Tries bought with the game's stars (services/games/tries_for_stars.py): the stars to play with
pay, the won ones never do, and the stars count as played once."""

from collections.abc import Awaitable, Callable

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")
Buy = Callable[..., Awaitable[tuple[int, dict]]]


@pytest.fixture
async def buy(web: TestClient, sessionmaker: async_sessionmaker) -> Buy:
    await open_game(sessionmaker)

    async def send(count: int, price: int | None) -> tuple[int, dict]:
        body = {"count": count, "price": price, "method": "wallet"}
        resp = await web.post("/api/tries/buy", headers=auth(), json=body)
        return resp.status, await resp.json()

    return send


async def _accounts(maker: async_sessionmaker) -> tuple[int, int, int, int]:
    """(bought tries, won tries, stars to play with, stars to take out)"""
    row = await user_row(maker)
    return (
        row.game_tries,
        row.bonus_tries,
        row.game_stars - row.game_stars_out,
        row.game_stars_out,
    )


async def test_the_stars_to_play_with_buy_a_pack_at_once(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=640, out=500)
    had = await _accounts(sessionmaker)
    assert await buy(5, 115) == (200, {"url": "", "method": "wallet"})
    assert await _accounts(sessionmaker) == (had[0] + 5, had[1], 25, 500)
    assert (await moves(sessionmaker))[-1] == ("tries", -115, 5)


async def test_the_won_stars_buy_nothing(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    await give(sessionmaker, stars=524, out=500)
    had = await _accounts(sessionmaker)
    status, body = await buy(1, 25)
    assert (status, body["error"], body["message"]) == (400, "notice", "Не хватает звёзд.")
    assert await _accounts(sessionmaker) == had


async def test_another_price_than_the_page_shows_takes_nothing(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=100, out=0)
    had = await _accounts(sessionmaker)
    for shown in (24, 26, None):
        status, body = await buy(1, shown)
        assert (status, body["error"]) == (409, "price_changed")
    assert (await buy(7, 175))[0] == 400  # no such pack
    assert await _accounts(sessionmaker) == had


async def test_a_second_tap_buys_nothing(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=100, out=0)
    assert (await buy(1, 25))[0] == 200
    assert (await buy(1, 25))[0] == 400
    assert (await _accounts(sessionmaker))[2] == 75


async def test_the_stars_count_as_played_once(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    """For the wager of a withdrawal and for the home's gifts: the tries' plays add nothing more."""
    await give(sessionmaker, stars=115, out=0)
    assert (await buy(5, 115))[0] == 200

    async def counted() -> tuple[int, int]:
        async with sessionmaker() as session:
            uow = Uow(session)
            act = await uow.antifraud.activity(PLAYER)
            assert act.deposited_stars == 0  # stars that were given are no payment
            return act.wagered_stars, await uow.gifts.spent(PLAYER)

    assert await counted() == (115, 115)
    async with sessionmaker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        for n in range(5):
            uow.add(
                GamePlay(
                    user_id=PLAYER,
                    game_id=game.id,
                    free=False,
                    source="bought",
                    request_id=f"played-{n}",
                    videos_count=0,
                    tries_count=0,
                    discount_pct=0,
                )
            )
        await uow.commit()
    assert await counted() == (115, 115)
