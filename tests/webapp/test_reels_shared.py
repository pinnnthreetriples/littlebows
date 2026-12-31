"""«Барабаны» beside the other games: a wheel play is the same with them and without, a prize the
owner took away still reaches the player who won it before, the wheel being off closes the door of
all the games but takes no prize."""

from random import Random

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.reels import ReelPrize
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import new_game
from shop_bot.services.games import play as play_module
from shop_bot.services.games.reels import spin as spin_module
from shop_bot.services.games.reels.terms import SWITCH
from shop_bot.webapp import api_reels
from tests.reels_setup import no_prizes, prize
from tests.video_stock import stock
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import play
from tests.webapp.reels_helpers import shop, spin

OTHER = PLAYER + 1
OWN = {"play_id", "order_id", "cards", "peeks"}  # the numbers of the rows, not the game


@pytest.fixture(autouse=True)
def _seeded(monkeypatch: pytest.MonkeyPatch, new_game_on: None, no_streak: None) -> None:
    monkeypatch.setattr(spin_module, "_RNG", Random(5))  # noqa: S311 - repeatable draws
    monkeypatch.setattr(api_reels, "SPIN_PAUSE", 0.0)


async def _get(web: TestClient, path: str, user_id: int = PLAYER) -> dict:
    resp = await web.get(path, headers=auth(user_id))
    assert resp.status == 200
    return await resp.json()


async def test_the_wheel_plays_the_same_after_the_reels(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two players with the same tries; one of them spins the reels first, for as many more."""
    game_id, tier_id = await open_game(
        sessionmaker, prizes=((0, 6), (1, 3), (2, 1)), tries=16, links=0
    )
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=OTHER, first_name="Борис", game_tries=10))
        await stock(uow, [f"https://mega.nz/x{n}" for n in range(60)])
        await no_prizes(uow)
        uow.session.add_all([prize("empty", 0, 3, 3), prize("stars", 7), prize("tries", 1)])
        await uow.settings.set(SWITCH, "1")
        await uow.commit()
    for user_id in (PLAYER, OTHER):  # the day's free try is one for all the games: both used it
        first = await play(web, game_id, tier_id, f"wheel-{user_id}-free", user_id)
        assert (await first.json())["free"] is True
    before = await _get(web, "/api/plays/last")
    for n in range(6):
        assert (await spin(web, f"reel-000{n}"))[0] == 200
    async with sessionmaker() as session:
        await session.execute(
            User.__table__.update()
            .where(User.id.in_((PLAYER, OTHER)))
            .values(game_tries=10, bonus_tries=0, game_stars=0, game_stars_out=0)
        )
        await session.commit()
    after = await _get(web, "/api/plays/last")  # the wheel's own play, not a spin of the reels
    assert (after["play_id"], after["game_id"]) == (before["play_id"], game_id)
    told: dict[int, list[dict]] = {}
    for user_id in (PLAYER, OTHER):
        monkeypatch.setattr(play_module, "_RNG", Random(11))  # noqa: S311 - the same draws
        for n in range(6):
            resp = await play(web, game_id, tier_id, f"wheel-{user_id}-{n}", user_id, deck=True)
            assert resp.status == 200, await resp.text()
            body = await resp.json()
            if body.get("held"):
                sent = {"play_id": body["play_id"], "action": "one", "chest": 0}
                path = "/api/play/chest"
                if body.get("cards"):
                    path, sent = "/api/play/choose", {"play_id": body["play_id"], "sell": []}
                await web.post(path, headers=auth(user_id), json=sent)
            body.get("chests", {}).pop("left", None)  # seconds by the clock
            told.setdefault(user_id, []).append(
                {k: v for k, v in body.items() if k not in OWN | {"gifts_spent"}}
            )
    assert told[PLAYER] == told[OTHER]


@pytest.mark.parametrize(("kind", "amount"), [("videos", 2), ("discount", 30)])
async def test_a_prize_taken_out_of_the_table_is_still_his_who_won_it(
    web: TestClient, sessionmaker: async_sessionmaker, kind: str, amount: int
) -> None:
    await shop(sessionmaker, prize(kind, amount))
    won = (await spin(web, "reel-0001"))[1]
    async with sessionmaker() as session:
        for one in await session.scalars(select(ReelPrize)):
            await session.delete(one)
        await session.commit()
    page = await _get(web, "/api/reels")
    assert (page["prizes"], page["waits"]) == ([], [won])
    assert (await spin(web, "reel-0001"))[1] == won  # the lost answer, asked again
    assert (await spin(web, "reel-0002"))[1]["error"] == "reels_off"  # nothing at all is left
    path, sent = "/api/play/choose", {"play_id": won["play_id"], "sell": []}
    if kind == "discount":
        unit = won["sale"]["unit"]
        path = "/api/play/sale"
        sent = {"play_id": won["play_id"], "action": "all", "price": unit}
        async with sessionmaker() as session:
            await Uow(session).users.add_tries(PLAYER, 20, bonus=False, kind="buy")
            await session.commit()
    resp = await web.post(path, headers=auth(), json=sent)
    assert resp.status == 200, await resp.text()
    body = await resp.json()
    assert (body.get("kept"), body.get("bought")) in ((2, None), (None, 3))
    assert (await _get(web, "/api/state"))["reels_waits"] is False


async def test_the_wheel_being_off_closes_the_door_of_the_reels_too(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """As the game stands: «Играть» opens nothing without the wheel (new_game.py `wheel_on`)."""
    await shop(sessionmaker, prize("videos", 1))
    won = (await spin(web, "reel-0001"))[1]
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.enabled = True
        await uow.settings.set(new_game.SWITCH, "1")
        await uow.commit()
        assert await new_game.games_url(uow, "https://x.test")
        wheel.enabled = False
        await uow.commit()
        assert await new_game.games_url(uow, "https://x.test") == ""
    state = await _get(web, "/api/state")
    assert (state["reels"], state["reels_waits"]) == (True, True)
    assert "wheel" not in [game["kind"] for game in state["games"]]
    assert (await _get(web, "/api/reels"))["waits"] == [won]
