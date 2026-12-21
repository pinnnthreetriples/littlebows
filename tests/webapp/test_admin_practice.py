"""«👑 Режим владельца»: the page's one question to the server, only for an admin and only reading."""

from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chests, peek
from shop_bot.services.games.prize import prize_value_stars
from shop_bot.webapp.admin_practice import PIECES
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.conftest import ADMIN, PLAYER, auth

API = "/api/admin/practice"
TOKEN = "P" * 20 + "{:02d}"


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        peeks_dir=tmp_path,
    )


async def videos(maker: async_sessionmaker, states: list[str]) -> list[str]:
    """One video for each state, a piece's token for the ready ones; the ready tokens."""
    ready = []
    async with maker() as s:
        for n, state in enumerate(states):
            link = VideoLink(url=f"https://t.me/c/123456/{n + 1}")
            s.add(link)
            await s.flush()
            token = TOKEN.format(n) if state == "ready" else None
            s.add(VideoPeek(link_id=link.id, state=state, token=token))
            if token:
                ready.append(token)
        await s.commit()
    return ready


async def test_a_player_is_refused(web: TestClient) -> None:
    assert (await web.get(API, headers=auth(PLAYER))).status == 403


async def test_the_owner_gets_ready_pieces_and_the_chests_price(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    ready = await videos(sessionmaker, ["ready"] * (PIECES + 2) + ["big", "off", "failed"])
    response = await web.get(API, headers=auth(ADMIN))
    assert response.status == 200
    body = await response.json()
    assert len(body["peeks"]) == PIECES
    assert set(body["peeks"]) <= {peek.address(t) for t in ready}
    async with sessionmaker() as s:
        assert body["chest_price"] == await chests.price(Uow(s))
        assert body["video_stars"] == await prize_value_stars(Uow(s), 1)


async def test_the_shops_video_price_for_the_discount_window(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, "video_price_stars", "60")
    assert (await (await web.get(API, headers=auth(ADMIN))).json())["video_stars"] == 60
    monkeypatch.setitem(settings.DEFAULTS, "video_price_stars", "0")
    assert (await (await web.get(API, headers=auth(ADMIN))).json())["video_stars"] == 0


async def test_no_pieces_while_the_preview_is_off(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await videos(sessionmaker, ["ready", "ready"])
    body = await (await web.get(API, headers=auth(ADMIN))).json()
    assert body["peeks"] == []


async def test_it_writes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    await videos(sessionmaker, ["ready", "big"])

    async def snapshot() -> tuple:
        async with sessionmaker() as s:
            rows = (await s.execute(select(VideoPeek).order_by(VideoPeek.link_id))).scalars()
            peeks = [(r.link_id, r.state, r.token, r.attempts) for r in rows]
            return peeks, await s.scalar(select(func.count()).select_from(VideoLink))

    before = await snapshot()
    for _ in range(3):
        assert (await web.get(API, headers=auth(ADMIN))).status == 200
    assert await snapshot() == before
