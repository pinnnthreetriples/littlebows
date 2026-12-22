"""What a play leaves for the owner's statistics (services/games/journal.py, webapp/refused.py):
the odds and prices it was made with, the key's way, the refusals, the hats of «Сапёр»."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.play_stats import GameConfig, GameKey, GameRefusal, PlayStat, RoomStat
from shop_bot.repos.uow import Uow
from shop_bot.services import throttle
from shop_bot.services.games.deck import settle_expired
from tests.webapp.conftest import ADMIN, PLAYER, auth, open_game
from tests.webapp.deck_helpers import age_play, choose, give, play

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _all[Row](maker: async_sessionmaker, model: type[Row]) -> list[Row]:
    async with maker() as session:
        return list(await session.scalars(select(model)))


async def _played(web: TestClient, game: tuple[int, int], request_id: str, **extra: object) -> dict:
    answer = await play(web, *game, request_id, deck=True, **extra)
    assert answer.status == 200
    return await answer.json()


async def _won(web: TestClient, game: tuple[int, int], request_id: str, **extra: object) -> int:
    return (await _played(web, game, request_id, **extra))["play_id"]


async def _spin(web: TestClient, request_id: str = "spin-req-0001") -> int:
    body = {"request_id": request_id}
    return (await web.post("/api/room/spin", headers=auth(), json=body)).status


async def test_the_odds_and_the_price_are_those_of_the_moment(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await open_game(sessionmaker, prizes=((0, 3), (1, 1)))
    await give(sessionmaker, stars=100)
    await _won(web, game, "play-req-0001")  # the day's free try
    await _won(web, game, "play-req-0002", pay="stars")
    async with sessionmaker() as session:
        await Uow(session).settings.set("game_try_price_stars", "30")
        await session.commit()
    await _won(web, game, "play-req-0003", pay="stars")
    plays, configs = await _all(sessionmaker, PlayStat), await _all(sessionmaker, GameConfig)
    first, second, third = plays
    assert [p.cost for p in plays] == [0, 25, 30]
    assert first.config_id == second.config_id != third.config_id and len(configs) == 2
    assert [c.data["settings"]["game_try_price_stars"] for c in configs] == ["25", "30"]
    empty, video = configs[0].data["prizes"]
    assert (empty["weight"], video["weight"], video["videos"]) == (3, 1, 1)
    assert set(second.weights) == {str(empty["id"]), str(video["id"])}
    assert configs[0].data["plan"]["key"] > 0 and not any(p.admin for p in plays)


async def test_an_admins_play_is_marked_and_a_replay_leaves_nothing_more(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await open_game(sessionmaker)
    for _ in range(2):
        assert (await play(web, *game, "play-req-0001", user_id=ADMIN)).status == 200
    [record] = await _all(sessionmaker, PlayStat)
    assert record.admin is True


async def test_a_sold_videos_key_leads_from_its_play_to_its_spin(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await open_game(sessionmaker, prizes=((2, 1),))
    await give(sessionmaker, keys=1)  # a key from before the records: it goes first
    won = await _played(web, game, "play-req-0001")
    play_id = won["play_id"]
    assert (await choose(web, play_id, [won["cards"][0]["id"]])).status == 200
    [record] = await _all(sessionmaker, PlayStat)
    assert record.chosen_at is not None and record.late is False
    assert await _spin(web) == 200
    [key] = await _all(sessionmaker, GameKey)
    assert (key.user_id, key.play_id, key.spin_id) == (PLAYER, play_id, None)
    assert await _spin(web, "spin-req-0002") == 200
    [key] = await _all(sessionmaker, GameKey)
    spins = await _all(sessionmaker, RoomStat)
    assert key.spin_id == spins[1].spin_id and spins[0].config_id == spins[1].config_id
    assert spins[0].limited is True  # the player never bought stars


async def test_a_choice_nobody_made_is_late(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    game = await open_game(sessionmaker, prizes=((1, 1),))
    play_id = await _won(web, game, "play-req-0001")
    await age_play(sessionmaker, play_id, minutes=24 * 60)
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    [record] = await _all(sessionmaker, PlayStat)
    assert record.late is True and record.chosen_at is not None


async def test_the_refused_plays_are_counted_with_their_reason(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await open_game(sessionmaker)
    await _won(web, game, "play-req-0001")
    assert (await play(web, *game, "play-req-0002", deck=True, pay="stars")).status == 400
    assert await _spin(web) == 400
    told = [(r.user_id, r.game, r.reason) for r in await _all(sessionmaker, GameRefusal)]
    assert told == [(PLAYER, "wheel", "no_stars"), (PLAYER, "room", "no_keys")]
    assert len(await _all(sessionmaker, PlayStat)) == 1


async def test_a_refused_withdrawal_is_counted_with_its_reason(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await give(sessionmaker, stars=100)
    body = {"request_id": "withdraw-0001"}
    refused = await web.post("/api/withdraw", headers=auth(), json=body)
    assert refused.status == 400
    [row] = await _all(sessionmaker, GameRefusal)
    assert (row.game, row.reason) == ("withdraw", (await refused.json())["error"])
    assert row.reason != "refused"


async def test_a_flood_of_bad_requests_is_one_refusal(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    game = await open_game(sessionmaker)
    monkeypatch.setattr(throttle, "COOLDOWN_SECONDS", 60.0)
    for _ in range(5):
        assert (await play(web, *game, "bad id")).status == 400
    assert [r.reason for r in await _all(sessionmaker, GameRefusal)] == ["refused"]


async def test_the_hats_are_kept_on_the_players_own_play_the_longer_story_wins(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game = await open_game(sessionmaker)
    play_id = await _won(web, game, "play-req-0001")

    async def tell(hats: str, play: int = play_id) -> str | None:
        event = {"name": "sapper_round", "props": {"hats": hats, "play": play, "done": True}}
        await web.post("/api/events", headers=auth(), json={"events": [event]})
        return (await _all(sessionmaker, PlayStat))[0].hats

    assert await tell("48") == "48"
    assert await tell("481") == "481"
    assert await tell("4") == "481"
    assert await tell("4810000") == "481"  # a hat opens once
    async with sessionmaker() as session:
        await session.execute(update(GamePlay).values(user_id=ADMIN))
        await session.commit()
    assert await tell("4815") == "481"
