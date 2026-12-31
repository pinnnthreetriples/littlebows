"""The gifts for the stars spent in the games: what counts, when they open, that each is given
once, and what keeps one closed (services/games/gifts.py)."""

import asyncio

import pytest
from aiogram import Bot
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.gifts import GameGift
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.room import StarMove
from shop_bot.db.models.shop import Order
from shop_bot.db.models.tariffs import TariffPurchase
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import give, moves, play, sent

pytestmark = pytest.mark.usefixtures("new_game_on")
LINK = "https://mega.nz/archive"


async def _set(maker: async_sessionmaker, **values: int) -> None:
    async with maker() as session:
        uow = Uow(session)
        for key, value in values.items():
            await uow.settings.set(key, str(value))
        await uow.commit()


async def _spend(maker: async_sessionmaker, stars: int, kind: str = "spin") -> None:
    async with maker() as session:
        session.add(StarMove(user_id=PLAYER, amount=-stars, kind=kind))
        await session.commit()


async def _tariff(maker: async_sessionmaker, url: str | None = LINK) -> int:
    """A tariff chosen by the owner as the «full» gift."""
    async with maker() as session:
        uow = Uow(session)
        tariff = await uow.tariffs.add("Архив")
        tariff.url = url
        await uow.commit()
        tariff_id = tariff.id
    await _set(maker, gift_full_tariff=tariff_id)
    return tariff_id


async def _gifts(web: TestClient) -> dict:
    return (await (await web.get("/api/state", headers=auth())).json())["gifts"]


async def _item(web: TestClient, kind: str) -> dict:
    return next(i for i in (await _gifts(web))["items"] if i["kind"] == kind)


async def _take(web: TestClient, kind: str) -> ClientResponse:
    return await web.post("/api/gift", headers=auth(), json={"kind": kind})


async def _count(maker: async_sessionmaker, model: type) -> int:
    async with maker() as session:
        return await session.scalar(select(func.count()).select_from(model)) or 0


async def test_a_play_for_stars_moves_the_counter_and_nothing_else_does(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game, tier = await open_game(sessionmaker)
    await give(sessionmaker, stars=100, out=0)
    assert (await play(web, game, tier)).status == 200  # the day's free one
    assert (await _gifts(web))["spent"] == 0
    paid = await play(web, game, tier, "gift-req-0002", pay="stars")
    assert paid.status == 200
    assert (await paid.json())["gifts_spent"] == 25  # the page moves its bar by it
    assert (await _gifts(web))["spent"] == 25
    for kind in ("withdraw", "chests", "sale"):
        await _spend(sessionmaker, 500, kind)
    async with sessionmaker() as session:
        session.add(StarMove(user_id=PLAYER, amount=900, kind="topup", ref=1))
        await session.commit()
    assert (await _gifts(web))["spent"] == 25


async def test_bought_tries_count_as_they_are_played_and_won_ones_do_not(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game, _tier = await open_game(sessionmaker)

    async def played(first: int, last: int) -> None:
        async with sessionmaker() as session:
            for n in range(first, last):
                row = GamePlay(user_id=PLAYER, game_id=game, free=False, request_id=f"gift{n}")
                row.source = "bought"
                session.add(row)
            await session.commit()

    async with sessionmaker() as session:
        for tries, stars in ((2, 50), (4, 80)):
            pack = Invoice(user_id=PLAYER, kind="game_tries", item=tries, method="stars", cents=0)
            pack.stars, pack.status = stars, "delivered"
            session.add(pack)
            await session.flush()
        await session.commit()
    assert (await _gifts(web))["spent"] == 0
    await played(0, 3)
    assert (await _gifts(web))["spent"] == 50 + 20
    await played(3, 8)  # two of them were won: six tries were bought in all
    assert (await _gifts(web))["spent"] == 50 + 80


async def test_the_videos_open_at_the_goal_and_come_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    await open_game(sessionmaker)
    await _set(sessionmaker, gift_super_videos=3)
    await _spend(sessionmaker, 1499)
    early = await _take(web, "super")
    assert early.status == 400 and (await early.json())["error"] == "not_yet"
    assert (await _item(web, "super"))["state"] == "save"

    await _spend(sessionmaker, 1)
    ready = {"kind": "super", "goal": 1500, "count": 3, "state": "ready", "url": None}
    assert await _item(web, "super") == ready
    before = await moves(sessionmaker)
    answers = await asyncio.gather(*(_take(web, "super") for _ in range(3)))
    for answer in answers:
        assert answer.status == 200
        assert (await answer.json())["gifts"]["items"][0]["state"] == "taken"
    assert await _count(sessionmaker, GameGift) == 1 and await _count(sessionmaker, Order) == 1
    assert await _count(sessionmaker, VideoIssue) == 3
    assert await moves(sessionmaker) == before, "a gift takes no stars"
    assert await sent(web, bot), "the videos go to the chat"
    assert (await _item(web, "super"))["state"] == "taken"


async def test_a_short_archive_keeps_the_gift_for_later(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker, links=2)
    await _set(sessionmaker, gift_super_videos=3)
    await _spend(sessionmaker, 1500)
    refused = await _take(web, "super")
    assert refused.status == 400 and "никуда не денется" in (await refused.json())["message"]
    assert await _count(sessionmaker, GameGift) == 0 and await _count(sessionmaker, Order) == 0
    assert (await _item(web, "super"))["state"] == "ready"


async def test_full_access_gives_the_link_once_and_keeps_it(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await _tariff(sessionmaker)
    await _spend(sessionmaker, 3000)
    assert (await _item(web, "full"))["url"] is None, "no link before it is taken"
    for _ in range(2):
        body = await (await _take(web, "full")).json()
        full = next(i for i in body["gifts"]["items"] if i["kind"] == "full")
        assert (full["state"], full["url"]) == ("taken", LINK)
    assert await _count(sessionmaker, TariffPurchase) == 1
    await _tariff(sessionmaker, "https://mega.nz/other")  # the owner chose another one
    full = await _item(web, "full")
    assert (full["state"], full["url"]) == ("taken", LINK)


async def test_an_archive_bought_in_the_bot_is_taken_already(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    tariff_id = await _tariff(sessionmaker)
    async with sessionmaker() as session:
        bought = TariffPurchase(user_id=PLAYER, tariff_id=tariff_id, tariff_name="Архив", url=LINK)
        bought.method, bought.cents, bought.stars = "stars", 500, 100
        session.add(bought)
        await session.commit()
    full = await _item(web, "full")
    assert (full["state"], full["url"]) == ("taken", LINK)


async def test_a_gift_the_owner_has_not_set_up_is_hidden(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await open_game(sessionmaker)
    await _spend(sessionmaker, 5000)
    assert [i["kind"] for i in (await _gifts(web))["items"]] == ["super"]  # no tariff is chosen
    await _tariff(sessionmaker, None)  # the one chosen has no link
    assert [i["kind"] for i in (await _gifts(web))["items"]] == ["super"]
    assert (await _take(web, "full")).status == 400
    await _set(sessionmaker, gift_super_stars=0)
    assert (await _gifts(web))["items"] == []
    assert (await _take(web, "super")).status == 400
    assert (await _take(web, "other")).status == 400
    assert await _count(sessionmaker, GameGift) == 0
