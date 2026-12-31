"""Reel previews and wins follow the same starter offer as purchases."""

from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT
from shop_bot.services.games import peek
from tests.reels_setup import prize
from tests.unit.starter_fakes import buy, setup
from tests.unit.starter_game_fakes import expected
from tests.video_stock import ready
from tests.webapp.chest_helpers import owned
from tests.webapp.conftest import PLAYER, auth
from tests.webapp.reels_helpers import shop, spin

pytestmark = pytest.mark.usefixtures("new_game_on")


async def _previews(web: TestClient) -> list[str]:
    response = await web.get("/api/reels", headers=auth())
    assert response.status == 200
    return (await response.json()).get("tease_peeks", [])


async def test_only_the_three_reels_that_flip_receive_previews(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await shop(sessionmaker, prize("videos"), links=0)
    await setup(sessionmaker, count=5, previews=False)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        for link, name in zip((await uow.video_starter.sequence())[:5], "ABCDE", strict=True):
            session.add(VideoPeek(link_id=link.id, state="ready", token=name * 22))
        await uow.commit()
    urls = await _previews(web)
    assert len(urls) == len(set(urls)) == 3
    assert set(urls) <= {peek.address(name * 22) for name in "ABCDE"}


async def test_preview_follows_configured_size_and_remaining_plan(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await shop(sessionmaker, prize("videos"), links=0)
    await setup(sessionmaker, count=17, previews=False, ordinary=0)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        regular = VideoLink(url="https://mega.nz/ordinary")
        session.add(regular)
        await session.flush()
        links = await uow.video_starter.sequence()
        for link, name in [(regular, "R"), (links[0], "A"), (links[16], "B")]:
            session.add(VideoPeek(link_id=link.id, state="ready", token=name * 22))
        await uow.commit()
        assert set(await _previews(web)) == {peek.address("A" * 22), peek.address("B" * 22)}
        assert not await uow.video_starter.has_plan(PLAYER)
        await uow.settings.set(COUNT, "18")  # incomplete offer
        await uow.commit()
        assert await _previews(web) == []
        await uow.settings.set(COUNT, "16")
        await uow.commit()
    assert await _previews(web) == [peek.address("A" * 22)]
    assert await buy(sessionmaker, PLAYER) == expected(16)[:1]
    assert await _previews(web) == []  # none ready in the remaining 15
    async with sessionmaker() as session:
        await ready(Uow(session))
        await session.commit()
    assert set(await buy(sessionmaker, PLAYER, 15)) == set(expected(16)[1:])
    assert await _previews(web) == [peek.address("R" * 22)]


async def test_withdrawn_and_premium_pieces_are_hidden_even_by_old_address(
    web: TestClient, sessionmaker: async_sessionmaker, tmp_path: Path, config: Settings
) -> None:
    config.peeks_dir = tmp_path
    await shop(sessionmaker, prize("videos"), links=0)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        links = [VideoLink(url=f"https://mega.nz/item{n}") for n in range(2)]
        session.add_all(links)
        await session.flush()
        for link, name in zip(links, "PD", strict=True):
            session.add(VideoPeek(link_id=link.id, state="ready", token=name * 22))
            peek.file_of(tmp_path, name * 22).write_bytes(b"RIFFwebp")
        await uow.commit()
        urls = await _previews(web)
        assert len(urls) == 2
        for url in urls:
            assert (await web.get(url)).status == 200
        links[0].channel_role = "premium"
        links[1].active = False
        await uow.commit()
        assert await peek.addresses(uow, links) == ["", ""]
        assert await _previews(web) == []
        for url in urls:
            assert (await web.get(url)).status == 404


@pytest.mark.parametrize(
    ("size", "left", "amount"), [(16, 1, 1), (16, 2, 1), (17, 3, 1), (17, 5, 5)]
)
async def test_reel_prize_stays_in_the_offer(
    web: TestClient, sessionmaker: async_sessionmaker, size: int, left: int, amount: int
) -> None:
    await shop(sessionmaker, prize("videos", amount))
    await setup(sessionmaker, count=size)
    bought = await buy(sessionmaker, PLAYER, size - left)
    status, body = await spin(web, "starter-spin", chests=True)
    assert status == 200
    trio = amount == 1
    assert ("chests" in body) == trio
    urls, _, _ = await owned(sessionmaker, body["order_id"])
    assert len(set(urls)) == (3 if trio else amount)
    assert not set(bought) & set(urls)
    assert len(set(urls) & set(expected(size))) == min(left, len(urls))


async def test_discount_fills_two_starter_chests_with_one_regular(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await shop(sessionmaker, prize("discount", 25))
    await setup(sessionmaker, count=2)
    status, body = await spin(web, "starter-sale", chests=True)
    assert status == 200 and body["sale"] and not body["coupon"]
    async with sessionmaker() as session:
        links, position = await Uow(session).video_starter.candidate(PLAYER)
        assert not links and position == 2


async def test_every_plain_spin_resamples_only_remaining_starters(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    from shop_bot.services import throttle, video_starter

    await shop(sessionmaker, prize("stars", 1))
    await setup(sessionmaker, count=16)
    bought = await buy(sessionmaker, PLAYER, 11)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(peek.SWITCH, "1")
        await uow.commit()
        links, _ = await uow.video_starter.candidate(PLAYER)
        assert len(links) == 5 and {link.url for link in links}.isdisjoint(bought)
        available = await peek.addresses(uow, links)
    monkeypatch.setattr(video_starter, "shuffle", lambda links: None)
    status, first = await spin(web, "plain-spin-1")
    assert status == 200 and first["reels"]["tease_peeks"] == available[:3]
    monkeypatch.setattr(video_starter, "shuffle", lambda links: links.reverse())
    throttle.reset()
    status, second = await spin(web, "plain-spin-2")
    assert status == 200 and second["reels"]["tease_peeks"] == available[::-1][:3]
    assert set(await buy(sessionmaker, PLAYER, 5)) == set(expected(16)) - set(bought)
