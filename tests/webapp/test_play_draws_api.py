"""What the page's requests leave for the statistics of the games: the choice about the won videos, the
hats of «Сапёр» and the refused plays."""

import asyncio
from datetime import timedelta

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_draws import GameRefusal, PlayDraw
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.play_draws import PlayDrawRepo
from shop_bot.repos.uow import Uow
from shop_bot.services.games.deck import settle_expired
from shop_bot.services.games.hold import HOLD_TIMEOUT
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp import api, api_room
from tests.sapper_on import sapper_on
from tests.video_stock import stock
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import choose, give, play

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _draw(maker: async_sessionmaker, play_id: int) -> PlayDraw:
    async with maker() as session:
        found = await session.get(PlayDraw, play_id)
        assert found is not None
        return found


async def _refused(maker: async_sessionmaker) -> dict[tuple[str, str], int]:
    async with maker() as session:
        return {(r.game, r.reason): r.count for r in await session.scalars(select(GameRefusal))}


@pytest.mark.parametrize("videos", [1, 2])  # the three chests, a deck
async def test_the_choice_is_dated_and_told_from_a_late_one(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings, videos: int
) -> None:
    game, tier = await open_game(sessionmaker, prizes=((videos, 1),), tries=1)
    first, second = [
        (await (await play(web, game, tier, f"draw-req-000{n}", deck=True)).json())["play_id"]
        for n in range(2)
    ]
    made = await _draw(sessionmaker, first)
    assert (made.chosen_at, made.late, made.admin) == (None, False, False)
    if videos == 1:
        body = {"play_id": first, "action": "sell"}
        answer = await web.post("/api/play/chest", headers=auth(), json=body)
    else:
        answer = await choose(web, first, [])
    assert answer.status == 200
    made = await _draw(sessionmaker, first)
    assert made.chosen_at is not None and made.late is False
    async with sessionmaker() as session:
        past = utc_now() - HOLD_TIMEOUT - timedelta(seconds=1)
        await session.execute(update(GamePlay).where(GamePlay.id == second).values(held_at=past))
        await session.commit()
        await settle_expired(Uow(session), bot, sessionmaker, config)
    made = await _draw(sessionmaker, second)
    assert made.chosen_at is not None and made.late is True


async def test_the_hats_of_the_players_own_play(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    mines, tier = await open_game(sessionmaker, kind="mines", prizes=((0, 1), (1, 0), (2, 1)))
    async with sessionmaker() as session:
        await sapper_on(Uow(session))
        session.add(User(id=PLAYER + 1, first_name="Б"))
        await session.commit()
    made = (await (await play(web, mines, tier, deck=True)).json())["play_id"]

    async def told(hats: object, user_id: int = PLAYER, play_id: int = made) -> str | None:
        body = {"play_id": play_id, "hats": hats}
        resp = await web.post("/api/play/shown", headers=auth(user_id), json=body)
        assert resp.status == 200  # whatever the page says, the prize is not held back
        return (await _draw(sessionmaker, made)).hats

    for wrong in (None, 48, "", "9", "44", "484", "012345", "4 8", ["4"], "٣"):
        assert await told(wrong) is None
    assert await told("48", PLAYER + 1) is None  # another player's
    assert await told("48", play_id=made + 1) is None
    assert await told("48") == "48"
    assert await told("4") == "48"  # a shorter story comes late
    assert await told("480") == "480"
    assert await told("123") == "480"


async def test_refused_plays_are_counted_by_the_game_and_the_reason(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    wheel, tier = await open_game(sessionmaker, prizes=((0, 1), (1, 0), (2, 1)))
    await give(sessionmaker)
    assert (await play(web, wheel, tier, "ref-req-0000")).status == 200
    for n in range(2):
        resp = await play(web, wheel, tier, f"ref-req-100{n}")
        assert (resp.status, (await resp.json())["error"]) == (400, "no_tries")
    resp = await play(web, wheel, tier, "ref-req-0002", pay="stars", price=1)
    assert (resp.status, (await resp.json())["error"]) == (409, "price_changed")
    resp = await play(web, wheel, tier, "ref-req-0003", pay="stars")
    assert (resp.status, (await resp.json())["error"]) == (400, "no_stars")
    async with sessionmaker() as session:
        mines = await Uow(session).games.game_by_kind("mines")
        assert mines is not None
    assert (await play(web, mines.id, tier, "ref-req-0004")).status == 400  # closed to the players
    assert (await play(web, 999, tier, "ref-req-0005")).status == 400  # there is no such game
    spun = {"request_id": "ref-req-0006"}
    resp = await web.post("/api/room/spin", headers=auth(), json=spun)
    assert (resp.status, (await resp.json())["error"]) == (400, "no_keys")
    expected = {
        **{("wheel", "no_tries"): 2, ("wheel", "price_changed"): 1, ("wheel", "no_stars"): 1},
        **{("mines", "refused"): 1, ("room", "no_keys"): 1},
    }
    assert await _refused(sessionmaker) == expected

    async def broken(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("no")

    monkeypatch.setattr(api, "play", broken)
    monkeypatch.setattr(api_room, "spin", broken)
    for user_id in (PLAYER, ADMIN):  # an admin's is a check: not counted
        assert (await play(web, wheel, tier, "ref-req-0007", user_id)).status == 500
        resp = await web.post("/api/room/spin", headers=auth(user_id), json=spun)
        assert resp.status == 500
    expected |= {("wheel", "failed"): 1, ("room", "failed"): 1}
    assert await _refused(sessionmaker) == expected


async def test_a_counter_that_fails_changes_no_answer(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    wheel, tier = await open_game(sessionmaker)
    assert (await play(web, wheel, tier, "ref-req-0000")).status == 200

    async def locked(*_args: object) -> None:
        raise OperationalError("INSERT", {}, Exception("database is locked"))

    monkeypatch.setattr(PlayDrawRepo, "refused", locked)
    resp = await play(web, wheel, tier, "ref-req-0001")
    assert (resp.status, (await resp.json())["error"]) == (400, "no_tries")
    assert await _refused(sessionmaker) == {}


async def test_plays_at_once_write_the_settings_once(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    wheel, tier = await open_game(sessionmaker, tries=5, links=0)
    # Five simultaneous plays can each hold three chests until the player chooses.
    async with sessionmaker() as session:
        await stock(Uow(session), [f"https://mega.nz/concurrent-{n}" for n in range(5 * 3)])
        await session.commit()
    await give(sessionmaker, keys=3, tries=(0, 5))
    plays = [play(web, wheel, tier, f"many-req-000{n}", deck=True) for n in range(5)]
    spins = [
        web.post("/api/room/spin", headers=auth(), json={"request_id": f"many-spin-000{n}"})
        for n in range(3)
    ]
    assert {r.status for r in await asyncio.gather(*plays, *spins)} == {200}
    async with sessionmaker() as session:
        draws = (await session.scalars(select(PlayDraw))).all()
        rooms = (await session.scalars(select(RoomSpin))).all()
    assert len(draws) == 5 and len({d.config_id for d in draws}) == 1
    assert len(rooms) == 3 and len({s.config_id for s in rooms}) == 1
