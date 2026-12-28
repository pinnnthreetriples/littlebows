"""The chests of a buyer still on the beginners' offer: the videos he did not keep go back to his
plan, next in line, so the offer never loses a video (owner 2026-12-19)."""

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.unit.starter_fakes import STARTER
from tests.webapp.chest_helpers import owned, pick, to_the_video
from tests.webapp.conftest import PLAYER

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _plan_left(maker: async_sessionmaker) -> list[str]:
    async with maker() as session:
        links, position = await Uow(session).video_starter.candidate(PLAYER)
        assert position >= 0
        return [link.url for link in links]


@pytest.mark.parametrize(("action", "chest", "kept"), [("one", 1, [1]), ("sell", None, [])])
@pytest.mark.parametrize("gifts", [0, 3])
async def test_the_videos_not_kept_come_next(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    action: str,
    chest: int | None,
    kept: list[int],
    gifts: int,
) -> None:
    body = await to_the_video(web, sessionmaker, gifts=gifts)
    held, _, _ = await owned(sessionmaker, body["order_id"])
    if gifts:
        assert set(held) == set(STARTER[:3])
    else:
        assert held == STARTER[:3]  # the offer's first three, in its order
    assert (await pick(web, body["play_id"], action, chest)).status == 200
    if kept:  # the two others wait for him until he leaves the page
        assert await _plan_left(sessionmaker) == STARTER[3:5]
        assert (await pick(web, body["play_id"], "skip")).status == 200
    back = [url for n, url in enumerate(held) if n not in kept]
    assert await _plan_left(sessionmaker) == [*back, *STARTER[3:5]]
