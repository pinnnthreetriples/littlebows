"""The video preview on the server: the pieces' addresses with the chests and the cards, the pieces
themselves, and the chests left after the free one (services/games/chest_rest.py, peek.py)."""

import asyncio
from datetime import timedelta
from pathlib import Path

import pytest
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_peek import VideoPeek
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chest_rest, peek
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.handlers.harness import TEST_TOKEN
from tests.webapp.chest_helpers import TWO, chest_row, owned, pick, to_the_video
from tests.webapp.conftest import ADMIN, auth, open_game
from tests.webapp.deck_helpers import give, moves, play

pytestmark = pytest.mark.usefixtures("new_game_on")
TOKEN = "A" * 21 + "{}"


@pytest.fixture
def config(tmp_path: Path) -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        webapp_url="https://games.test",
        admin_ids=frozenset({ADMIN}),
        peeks_dir=tmp_path,
    )


@pytest.fixture
def peek_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")


async def pieces(maker: async_sessionmaker, folder: Path, skip: str = "") -> dict[str, str]:
    """A made piece for every video but `skip` (a url): {url: address}."""
    made = {}
    async with maker() as session:
        for n, link in enumerate(await session.scalars(select(VideoLink).order_by(VideoLink.id))):
            if link.url == skip:
                await session.delete(await session.get(VideoPeek, link.id))
                continue
            token = TOKEN.format(chr(ord("a") + n % 26))
            await session.merge(VideoPeek(link_id=link.id, state="ready", token=token))
            (folder / f"{token}.webp").write_bytes(b"RIFF....WEBP")
            made[link.url] = peek.address(token)
        await session.commit()
    return made


async def test_without_the_switch_the_page_gets_no_pieces_and_the_others_still_wait(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    made = await pieces(sessionmaker, config.peeks_dir)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert "peeks" not in last["chests"]
    answer = await (await pick(web, body["play_id"], "one", 0)).json()
    assert (answer["rest"], answer["taken"]) == ("held", [0])
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert len(lines) == 1 and mine == 1
    assert (
        await web.get(next(iter(made.values())))
    ).status == 404  # no piece is served while the switch is off


@pytest.mark.usefixtures("peek_on")
async def test_the_chests_carry_their_pieces_in_order_and_the_pieces_are_served(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    lines, _, _ = await owned(sessionmaker, body["order_id"])
    made = await pieces(sessionmaker, config.peeks_dir, skip=lines[1])
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["chests"]["peeks"] == [made[lines[0]], "", made[lines[2]]]
    resp = await web.get(made[lines[0]])
    assert resp.status == 200 and resp.headers["Content-Type"] == "image/webp"
    assert resp.headers["Cache-Control"] == "private, no-cache"
    headers = {"If-None-Match": resp.headers["ETag"]}
    cached = await web.get(made[lines[0]], headers=headers)
    assert cached.status == 304 and cached.headers["Cache-Control"] == "private, no-cache"
    assert (await web.get(peek.address(TOKEN.format("z")))).status == 404  # never made
    assert (await web.get(f"{peek.PATH}..%2F..%2Fbot.webp")).status == 404
    async with sessionmaker() as session:
        for row in await session.scalars(select(VideoPeek)):
            row.state = "off"  # the owner took the pieces away
        await session.commit()
    assert (await web.get(made[lines[0]])).status == 404
    assert (await web.get(made[lines[0]], headers=headers)).status == 404


async def _rest_order(web: TestClient, maker: async_sessionmaker, play_id: int) -> int:
    await asyncio.gather(*web.app[TASKS])  # the free video's sending ends first
    chest = await chest_row(maker, play_id)
    assert chest.rest == "held" and chest.rest_order_id is not None
    return chest.rest_order_id


async def test_after_the_free_chest_the_two_others_wait_and_can_be_bought(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    before, _, _ = await owned(sessionmaker, body["order_id"])
    answer = await (await pick(web, body["play_id"], "one", 1)).json()
    assert answer["outcome"] == "one" and answer["rest"] == "held"
    lines, status, mine = await owned(sessionmaker, body["order_id"])
    assert lines == [before[1]] and mine == 1 and status != "cancelled"
    rest_id = await _rest_order(web, sessionmaker, body["play_id"])
    rest_lines, rest_status, rest_mine = await owned(sessionmaker, rest_id)
    assert rest_lines == [before[0], before[2]] and rest_status == "pending" and rest_mine == 2
    async with sessionmaker() as session:
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
    assert {(r.order_id, r.position) for r in rows} == {
        (body["order_id"], 0),
        (rest_id, 0),
        (rest_id, 1),
    }
    assert all(r.next_attempt_at == chest_rest.NEVER for r in rows if r.order_id == rest_id)
    # The page saying they were shown does not send what is only offered.
    await web.post("/api/play/shown", headers=auth(), json={"order_id": rest_id})
    async with sessionmaker() as session:
        held = select(VideoDelivery.next_attempt_at).where(VideoDelivery.order_id == rest_id)
        assert set(await session.scalars(held)) == {chest_rest.NEVER}
    resp = await pick(web, body["play_id"], "rest")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    await give(sessionmaker, stars=200, tries=(0, 7))
    both = [await (await pick(web, body["play_id"], "rest")).json() for _ in range(2)]
    assert [a["rest"] for a in both] == ["taken", "taken"]
    assert [a["tries"] for a in both] == [1, 1]  # a repeat takes nothing more
    assert await moves(sessionmaker) == []  # the stars are only to be taken out
    _, rest_status, rest_mine = await owned(sessionmaker, rest_id)
    assert rest_status == "delivered" and rest_mine == 2
    chest = await chest_row(sessionmaker, body["play_id"])
    assert (chest.paid_tries, chest.paid_bought) == (TWO, TWO)


async def test_skipped_or_unanswered_the_two_go_back_to_the_archive(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    await pick(web, body["play_id"], "one", 0)
    rest_id = await _rest_order(web, sessionmaker, body["play_id"])
    answer = await (await pick(web, body["play_id"], "skip")).json()
    assert answer["rest"] == "gone"
    lines, status, mine = await owned(sessionmaker, rest_id)
    assert status == "cancelled" and mine == 0 and lines == []
    late = await (await pick(web, body["play_id"], "rest")).json()
    assert late["rest"] == "gone" and await moves(sessionmaker) == []


async def test_an_offer_nobody_answered_ends_after_ten_minutes(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    await pick(web, body["play_id"], "one", 2)
    rest_id = await _rest_order(web, sessionmaker, body["play_id"])
    async with sessionmaker() as session:
        await chest_rest.expire(Uow(session), utc_now())
    assert (await chest_row(sessionmaker, body["play_id"])).rest == "held"  # not yet
    async with sessionmaker() as session:
        later = utc_now() + chest_rest.REST_TIMEOUT + timedelta(seconds=1)
        await chest_rest.expire(Uow(session), later)
    assert (await chest_row(sessionmaker, body["play_id"])).rest == "gone"
    assert (await owned(sessionmaker, rest_id))[1] == "cancelled"


async def test_rest_without_an_offer_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert (await pick(web, body["play_id"], "rest")).status == 400  # no chest opened yet
    async with sessionmaker() as session:
        assert (await session.get(NewbieChest, body["play_id"])).rest is None


@pytest.mark.usefixtures("peek_on")
async def test_a_deck_of_several_videos_never_carries_pieces(
    web: TestClient, sessionmaker: async_sessionmaker, config: Settings
) -> None:
    """Two and more videos are shown without pieces (owner 2026-12-19), so the page never gets
    their addresses."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((3, 1),))
    assert (await play(web, game_id, tier_id, deck=True)).status == 200
    await pieces(sessionmaker, config.peeks_dir)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert [card["peek"] for card in last["cards"]] == [None, None, None]


@pytest.mark.usefixtures("peek_on")
async def test_a_one_video_deck_carries_its_piece(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # one video as a card: only an archive of fewer than three gives it (chests.py)
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),), links=2)
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    assert body["cards"][0]["peek"].startswith(peek.PATH)
    lines, _, _ = await owned(sessionmaker, body["order_id"])
    made = await pieces(sessionmaker, config.peeks_dir)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert [card["peek"] for card in last["cards"]] == [made[lines[0]]]
