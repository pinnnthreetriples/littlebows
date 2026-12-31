"""The chests of a buyer still on the beginners' offer: the videos he did not keep go back to his
plan, ready for another draw, so the offer never loses a video (owner 2026-12-19)."""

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
async def test_the_videos_not_kept_return_to_the_pool(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    action: str,
    chest: int | None,
    kept: list[int],
    gifts: int,
) -> None:
    body = await to_the_video(web, sessionmaker, gifts=gifts)
    held, _, _ = await owned(sessionmaker, body["order_id"])
    assert len(set(held)) == 3 and set(held) <= set(STARTER[:5])
    later = set(STARTER[:5]) - set(held)
    assert (await pick(web, body["play_id"], action, chest)).status == 200
    if kept:  # the two others wait for him until he leaves the page
        assert set(await _plan_left(sessionmaker)) == later
        assert (await pick(web, body["play_id"], "skip")).status == 200
    back = [url for n, url in enumerate(held) if n not in kept]
    assert set(await _plan_left(sessionmaker)) == later | set(back)
