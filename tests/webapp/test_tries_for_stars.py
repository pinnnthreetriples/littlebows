"""Tries bought with the game's stars (services/games/tries_for_stars.py): the stars to play with
pay, the won ones never do, and the stars count as played once."""

from collections.abc import Awaitable, Callable
from itertools import count as numbers

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import PromoCode, User
from shop_bot.repos.uow import Uow
from shop_bot.services import suspicion, throttle
from shop_bot.services.lifetime import utc_now
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")
Buy = Callable[..., Awaitable[tuple[int, dict]]]


@pytest.fixture
async def buy(web: TestClient, sessionmaker: async_sessionmaker) -> Buy:
    await open_game(sessionmaker)

    asked = numbers()

    async def send(
        count: int, price: int | None, request_id: object = None, user: int = PLAYER
    ) -> tuple[int, dict]:
        """Every press is a request of its own unless `request_id` repeats one."""
        name = f"buy-req-{next(asked):04}" if request_id is None else request_id
        body = {"count": count, "price": price, "method": "wallet", "request_id": name}
        resp = await web.post("/api/tries/buy", headers=auth(user), json=body)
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
    assert await buy(5, 122) == (200, {"url": "", "method": "wallet"})
    assert await _accounts(sessionmaker) == (had[0] + 5, had[1], 18, 500)
    assert (await moves(sessionmaker))[-1] == ("tries", -122, 5)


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


async def test_the_request_whose_answer_was_lost_is_paid_once(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The page asks again with the same request: the answer comes at once, nothing more is taken."""
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=500, out=0)
    had = await _accounts(sessionmaker)
    for _ in range(3):
        assert await buy(5, 122, "the-same-req-1") == (200, {"url": "", "method": "wallet"})
    assert await _accounts(sessionmaker) == (had[0] + 5, had[1], 378, 0)
    assert await moves(sessionmaker) == [("tries", -122, 5)]


async def test_a_request_is_its_players_own_and_has_a_name(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    await give(sessionmaker, stars=500, out=0)
    assert (await buy(1, 25, "the-same-req-1"))[0] == 200
    status, body = await buy(1, 25, "the-same-req-1", PLAYER + 1)
    assert (status, body["message"]) == (400, "Этот запрос уже использован.")
    assert suspicion._seen[(suspicion.FOREIGN, PLAYER + 1)].count == 1  # the admins are told
    for bad in ("", "short", 12345678, "x" * 65):
        assert (await buy(1, 25, bad))[0] == 400
    assert (await _accounts(sessionmaker))[2] == 475


async def test_the_players_discount_is_not_for_his_own_stars(
    buy: Buy, web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The page shows both prices; the stars pay the pack's own one, and the code stays unused."""
    await give(sessionmaker, stars=200, out=0)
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
    assert (await _accounts(sessionmaker))[2] == 78
    assert (await user_row(sessionmaker)).promo_code == "TRIES"


async def test_a_press_at_the_new_price_is_not_too_often(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=100, out=0)
    assert (await buy(1, 20))[0] == 409
    assert (await buy(1, 25))[0] == 200


async def test_a_second_tap_buys_nothing(
    buy: Buy, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    await give(sessionmaker, stars=100, out=0)
    assert (await buy(1, 25))[0] == 200
    assert (await buy(1, 25))[0] == 400
    assert (await _accounts(sessionmaker))[2] == 75


async def _counted(maker: async_sessionmaker) -> tuple[int, int]:
    """What the wager of a withdrawal and the home's gifts count."""
    async with maker() as session:
        uow = Uow(session)
        act = await uow.antifraud.activity(PLAYER)
        return act.wagered_stars, await uow.gifts.spent(PLAYER)


async def _played(maker: async_sessionmaker, plays: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        for n in range(plays):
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


async def test_the_stars_count_as_played_once(buy: Buy, sessionmaker: async_sessionmaker) -> None:
    """The tries' plays add nothing more."""
    await give(sessionmaker, stars=122, out=0)
    assert (await buy(5, 122))[0] == 200
    async with sessionmaker() as session:  # stars that were given are no payment
        assert (await Uow(session).antifraud.activity(PLAYER)).deposited_stars == 0
    assert await _counted(sessionmaker) == (122, 122)
    await _played(sessionmaker, 5)
    assert await _counted(sessionmaker) == (122, 122)


async def test_buying_for_stars_takes_nothing_from_what_was_counted(
    buy: Buy, sessionmaker: async_sessionmaker
) -> None:
    """Five tries bought with money are played: five more for stars add their price to them."""
    await give(sessionmaker, stars=122, out=0)
    async with sessionmaker() as session:
        session.add(
            Invoice(
                user_id=PLAYER,
                kind="game_tries",
                item=5,
                method="stars",
                status="delivered",
                cents=250,
                stars=125,
                expires_at=utc_now(),
            )
        )
        await session.commit()
    await _played(sessionmaker, 5)
    assert await _counted(sessionmaker) == (125, 125)
    assert (await buy(5, 122))[0] == 200
    assert await _counted(sessionmaker) == (247, 247)
