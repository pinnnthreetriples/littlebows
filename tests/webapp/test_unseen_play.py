"""GET /api/plays/last?play=<id>: a play whose outcome the page never showed (S1)."""

from datetime import timedelta

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.sale import SaleChest
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.sapper_on import sapper_on
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.contract_shapes import check
from tests.webapp.deck_helpers import play

OTHER = PLAYER + 1


async def _game(
    maker: async_sessionmaker,
    kind: str = "mines",
    videos: int = 0,
    tries: int = 0,
    discount: int = 0,
    coupon: bool = False,
) -> tuple[int, int]:
    """The game open to the player, with one prize that always wins (a rare video keeps
    the pool worth playing)."""
    game_id, tier_id = await open_game(maker, kind=kind, prizes=((3, 1),))
    async with maker() as session:
        uow = Uow(session)
        prize = await uow.games.add_prize(
            tier_id, videos, 1_000_000, tries_count=tries, discount_pct=discount
        )
        prize.coupon = coupon
        await uow.settings.set("game_streak_bonus_enabled", "0")
        await sapper_on(uow)
        await uow.commit()
    return game_id, tier_id


async def _won(web: TestClient, game: tuple[int, int], request_id: str = "unseen-0001") -> dict:
    resp = await play(web, *game, request_id, deck=True)
    assert resp.status == 200, await resp.text()
    return await resp.json()


async def _ask(web: TestClient, play_id: object = None, user: int = PLAYER) -> dict | None:
    params = {} if play_id is None else {"play": str(play_id)}
    resp = await web.get("/api/plays/last", params=params, headers=auth(user))
    assert resp.status == 200, await resp.text()
    body = await resp.json()
    if body is not None:
        check(body, "Play")
    return body


async def _age(maker: async_sessionmaker, play_id: int, minutes: int) -> None:
    """The play, its hold and its sale as they were made `minutes` ago."""
    at = utc_now() - timedelta(minutes=minutes)
    async with maker() as session:
        row = await session.get(GamePlay, play_id)
        assert row is not None
        row.created_at, row.held_at = at, at if row.held_at else None
        await session.execute(
            update(SaleChest).where(SaleChest.play_id == play_id).values(created_at=at)
        )
        await session.commit()


@pytest.mark.parametrize(
    ("prize", "has"),
    [
        ({"videos": 1}, "chests"),
        ({"videos": 2}, "cards"),
        ({"tries": 2}, "won_tries"),
        ({"discount": 25}, "sale"),
        ({"discount": 25, "coupon": True}, "offer"),
        ({}, "params"),  # the bomb
    ],
)
async def test_every_prize_of_the_sapper_is_answered_after_the_plain_question_forgot_it(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, prize: dict, has: str
) -> None:
    body = await _won(web, await _game(sessionmaker, **prize))
    assert body[has]
    asked = await _ask(web, body["play_id"])
    assert asked == await _ask(web)
    assert asked is not None and asked[has] and "offer" in asked
    await _age(sessionmaker, body["play_id"], 11)
    old = await _ask(web, body["play_id"])
    assert old is not None and (old["play_id"], old["params"]) == (body["play_id"], body["params"])
    assert old[has] if has != "cards" else old["held"]
    if not prize.get("videos"):  # a held deck is the plain question's however old
        assert await _ask(web) is None
    await _age(sessionmaker, body["play_id"], 31)
    assert await _ask(web, body["play_id"]) is None


@pytest.mark.parametrize("videos", [1, 2])
async def test_a_video_whose_hold_ran_out_is_not_held(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, videos: int
) -> None:
    body = await _won(web, await _game(sessionmaker, videos=videos))
    await _age(sessionmaker, body["play_id"], 16)
    old = await _ask(web, body["play_id"])
    assert old is not None and old["videos"] == videos
    assert not {"held", "cards", "chests"} & old.keys()


async def test_the_wheels_sale_is_answered_while_it_is_open(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _won(web, await _game(sessionmaker, kind="wheel", discount=25))
    await _age(sessionmaker, body["play_id"], 29)
    old = await _ask(web, body["play_id"])
    assert old is not None and old["sale"]["state"] == "held"


async def test_a_newer_wheel_play_does_not_hide_the_sappers(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    mines = await _game(sessionmaker, tries=2)
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.enabled = True
        await uow.commit()
        wheel_id = wheel.id
    first = await _won(web, mines)
    second = await play(web, wheel_id, mines[1], "unseen-0002", deck=True)
    assert second.status == 200, await second.text()
    newest = (await second.json())["play_id"]
    assert (await _ask(web) or {}).get("play_id") == newest
    assert (await _ask(web, first["play_id"]) or {}).get("game_id") == mines[0]


@pytest.mark.parametrize(
    "asked", ["", "0", "-1", "999999", "abc", "1.5", " 1", "1_0", "١", "9" * 19, "9" * 5000]
)
async def test_an_unknown_or_malformed_id_is_null(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None, asked: str
) -> None:
    await _won(web, await _game(sessionmaker, tries=1))
    assert await _ask(web, asked) is None


async def test_another_players_play_is_null(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _won(web, await _game(sessionmaker, tries=1))
    assert await _ask(web, body["play_id"], user=OTHER) is None


async def test_the_closed_game_answers_null(
    web: TestClient, sessionmaker: async_sessionmaker, new_game_on: None
) -> None:
    body = await _won(web, await _game(sessionmaker, tries=1))
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("new_games_enabled", "0")
        await uow.commit()
    assert await _ask(web, body["play_id"]) is None
