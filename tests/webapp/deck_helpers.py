"""Shared pieces of the deck, room and wallet tests."""

import asyncio
from datetime import timedelta

from aiogram import Bot
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import User
from shop_bot.db.models.videos import VideoIssue
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import RecordingSession
from tests.handlers.harness_calls import as_plain
from tests.webapp.conftest import PLAYER, auth


async def play(
    web: TestClient,
    game_id: int,
    tier_id: int,
    request_id: str = "deck-req-0001",
    user_id: int = PLAYER,
    **extra: object,
) -> ClientResponse:
    body = {"game_id": game_id, "tier_id": tier_id, "request_id": request_id, **extra}
    return await web.post("/api/play", headers=auth(user_id), json=body)


async def choose(
    web: TestClient, play_id: int, sell: list[int], user_id: int = PLAYER
) -> ClientResponse:
    body = {"play_id": play_id, "sell": sell}
    return await web.post("/api/play/choose", headers=auth(user_id), json=body)


async def sent(web: TestClient, bot: Bot) -> list[str]:
    """Texts sent to the player once the background deliveries are done."""
    await asyncio.gather(*web.app[TASKS])
    assert isinstance(bot.session, RecordingSession)
    calls = bot.session.calls
    return [
        as_plain(c).text
        for c in calls
        if type(c).__name__ in ("SendMessage", "SendRichMessage") and c.chat_id == PLAYER
    ]


async def give(
    maker: async_sessionmaker,
    keys: int = 0,
    stars: int = 0,
    out: int | None = None,
    tries: tuple[int, int] = (0, 0),
) -> None:
    """Keys and game stars for the player (the user exists); `out` of the stars can be taken out
    (None: all of them, as won stars); `tries`: the won and the bought ones."""
    values = {
        "game_keys": keys,
        "game_stars": stars,
        "game_stars_out": stars if out is None else out,
        "bonus_tries": tries[0],
        "game_tries": tries[1],
    }
    async with maker() as session:
        await session.execute(update(User).where(User.id == PLAYER).values(**values))
        await session.commit()


async def user_row(maker: async_sessionmaker, user_id: int = PLAYER) -> User:
    async with maker() as session:
        user = await session.get(User, user_id)
        assert user is not None
        return user


async def moves(
    maker: async_sessionmaker, user_id: int = PLAYER
) -> list[tuple[str, int, int | None]]:
    async with maker() as session:
        stmt = select(StarMove).where(StarMove.user_id == user_id).order_by(StarMove.id)
        return [(m.kind, m.amount, m.ref) for m in await session.scalars(stmt)]


async def issues(maker: async_sessionmaker) -> int:
    async with maker() as session:
        return len(list(await session.scalars(select(VideoIssue.id))))


async def age_play(maker: async_sessionmaker, play_id: int, minutes: int) -> None:
    """The play was made `minutes` ago: its hold started then."""
    async with maker() as session:
        then = utc_now() - timedelta(minutes=minutes)
        await session.execute(
            update(GamePlay).where(GamePlay.id == play_id).values(created_at=then, held_at=then)
        )
        await session.commit()
