"""The chests of a «Скидка» sector (services/games/sale.py): three videos at the won discount,
here and now only, bought one, the other two, all at once or none; the coupon when they cannot be
offered; the half-hour safety net."""

import asyncio
from datetime import timedelta

import pytest
from aiohttp import ClientResponse
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.discounts import WonDiscount
from shop_bot.db.models.sale import SaleChest
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services.games import sale
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.webapp.conftest import PLAYER, auth, open_game
from tests.webapp.deck_helpers import choose, give, moves, play, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")
OTHER = PLAYER + 1
FULL, UNIT = 3, 2  # the tries of a video, and with 25% off (services/games/video_price.py)


async def _game(
    maker: async_sessionmaker, links: int = 10, coupon: bool = False
) -> tuple[int, int]:
    """A wheel whose discount of 25% always wins (2 videos at weight 1 beside it)."""
    game_id, tier_id = await open_game(maker, prizes=((2, 1),), links=links)
    async with maker() as session:
        uow = Uow(session)
        prize = await uow.games.add_prize(tier_id, 0, 1_000_000, discount_pct=25)
        prize.coupon = coupon
        await uow.settings.set("game_streak_bonus_enabled", "0")  # its stars are not counted here
        await uow.commit()
    return game_id, tier_id


async def _won(
    web: TestClient, maker: async_sessionmaker, links: int = 10, coupon: bool = False
) -> dict:
    game_id, tier_id = await _game(maker, links, coupon)
    resp = await play(web, game_id, tier_id, "sale-req-0001", deck=True)
    assert resp.status == 200, await resp.text()
    return await resp.json()


@pytest.mark.parametrize("asked", [{}, {"deck": False}])
async def test_a_request_without_the_deck_word_gets_the_chests_too(
    web: TestClient, sessionmaker: async_sessionmaker, asked: dict
) -> None:
    """The word is the request's, so anyone can leave it out: that used to give the 24-hour
    coupon, the same percent off a purchase of up to 50 videos instead of three."""
    game_id, tier_id = await _game(sessionmaker)
    body = await (await play(web, game_id, tier_id, "sale-req-0001", **asked)).json()
    assert (body["product_name"], body["coupon"], body["offer"]) == ("Скидка 25%", False, None)
    assert (body["sale"]["count"], body["sale"]["state"]) == (3, "held")
    async with sessionmaker() as session:
        assert await session.scalar(select(WonDiscount.user_id)) is None


async def _act(
    web: TestClient,
    play_id: int,
    action: str,
    chest: int | None = None,
    user: int = PLAYER,
    price: int | None = UNIT,
) -> ClientResponse:
    body = {"play_id": play_id, "action": action, "chest": chest, "price": price}
    return await web.post("/api/play/sale", headers=auth(user), json=body)


async def _kept(maker: async_sessionmaker) -> int:
    """How many videos wait in the queue until they are bought."""
    async with maker() as session:
        kept = VideoDelivery.next_attempt_at == sale.NEVER
        return len(list(await session.scalars(select(VideoDelivery.id).where(kept))))


async def _row(maker: async_sessionmaker, play_id: int) -> SaleChest:
    async with maker() as session:
        row = await session.get(SaleChest, play_id)
        assert row is not None
        return row


async def _orders(maker: async_sessionmaker) -> list[tuple[str, int]]:
    """The player's orders: (status, videos); a cancelled one is empty, its videos went back."""
    async with maker() as session:
        stmt = select(Order).where(Order.user_id == PLAYER).order_by(Order.id)
        return [(o.status, len(o.content.splitlines())) for o in await session.scalars(stmt)]


async def test_the_sector_offers_three_chests_at_the_discounted_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    assert (body["discount"], body["coupon"], body["offer"]) == (25, False, None)
    offer = body["sale"]
    assert (offer["percent"], offer["price"], offer["unit"]) == (25, FULL, UNIT)
    assert (offer["state"], offer["bought"], offer["count"], len(offer["peeks"])) == (
        "held",
        0,
        3,
        3,
    )
    assert body["product_name"] == "Скидка 25%"
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["sale"]["state"] == "held"
    assert await _orders(sessionmaker) == [("pending", 3)]  # held, not yet the player's


async def test_one_then_the_other_two_at_the_same_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    play_id = body["play_id"]
    await give(sessionmaker, tries=(1, 9))
    one = await (await _act(web, play_id, "one", 1)).json()
    assert (one["state"], one["bought"], one["chest"], one["tries"]) == ("rest", 1, 1, 8)
    again = await (await _act(web, play_id, "one", 1)).json()
    assert (again["bought"], again["taken"], again["tries"]) == (1, [1], 8)  # a repeat
    rest = await (await _act(web, play_id, "rest")).json()
    assert (rest["state"], rest["bought"], rest["taken"], rest["tries"]) == (
        "done",
        3,
        [0, 1, 2],
        4,
    )
    assert await moves(sessionmaker) == []  # no stars
    await asyncio.gather(*web.app[TASKS])
    assert sorted(await _orders(sessionmaker)) == [("delivered", 1), ("delivered", 2)]
    row = await _row(sessionmaker, play_id)
    assert (row.paid_tries, row.paid_bought, row.paid) == (6, 5, 0)  # one of the six was won
    assert (row.bought, row.settled_at is not None) == (3, True)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert "sale" not in last


async def test_any_chest_in_any_order_one_by_one(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    play_id, peeks = body["play_id"], body["sale"]["peeks"]
    await give(sessionmaker, tries=(1, 9))
    one = await (await _act(web, play_id, "one", 2)).json()
    assert (one["state"], one["taken"], one["tries"]) == ("rest", [2], 8)
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["sale"]["peeks"] == [peeks[0], peeks[1], ""]  # each chest keeps its own piece
    two = await (await _act(web, play_id, "one", 0)).json()
    assert (two["state"], two["taken"], two["bought"]) == ("rest", [0, 2], 2)
    three = await (await _act(web, play_id, "one", 1)).json()
    assert (three["state"], three["taken"], three["bought"], three["tries"]) == (
        "done",
        [0, 1, 2],
        3,
        4,
    )
    await asyncio.gather(*web.app[TASKS])
    assert sorted(await _orders(sessionmaker)) == [("delivered", 1)] * 3
    assert (await _act(web, play_id, "one", 5)).status == 200  # over: answered as it stands


async def test_a_chest_that_is_not_there(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(1, 9))
    assert (await _act(web, body["play_id"], "one", 3)).status == 400
    assert (await _act(web, body["play_id"], "one")).status == 400
    assert (await user_row(sessionmaker)).tries_balance == 10


async def test_all_three_at_once(web: TestClient, sessionmaker: async_sessionmaker) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(1, 9))
    answer = await (await _act(web, body["play_id"], "all")).json()
    assert (answer["state"], answer["bought"], answer["tries"]) == ("done", 3, 4)
    await asyncio.gather(*web.app[TASKS])
    assert await _orders(sessionmaker) == [("delivered", 3)]


async def test_too_few_tries_write_nothing_and_the_offer_stands(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(3, 2))
    resp = await _act(web, body["play_id"], "all")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert (await user_row(sessionmaker)).tries_balance == 5
    assert (await _row(sessionmaker, body["play_id"])).state == "held"
    one = await (await _act(web, body["play_id"], "one", 0)).json()  # one is within reach
    assert (one["state"], one["tries"]) == ("rest", 3)


@pytest.mark.parametrize("shown", [None, 60, FULL])
async def test_a_page_that_shows_another_price_pays_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, shown: int | None
) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(0, 200))
    resp = await _act(web, body["play_id"], "all", price=shown)
    assert resp.status == 409 and (await resp.json())["error"] == "price_changed"
    assert (await user_row(sessionmaker)).game_tries == 200


async def test_an_offer_from_before_the_prices_in_tries_takes_todays_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    async with sessionmaker() as session:
        old = {"price": 80, "unit": 60, "price_tries": None, "unit_tries": None}
        await session.execute(update(SaleChest).values(**old))
        await session.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert (last["sale"]["price"], last["sale"]["unit"]) == (FULL, UNIT)
    await give(sessionmaker, tries=(0, 6))
    assert (await _act(web, body["play_id"], "all")).status == 200
    assert (await user_row(sessionmaker)).game_tries == 0


async def test_closed_the_videos_go_back_and_nothing_is_paid(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    answer = await (await _act(web, body["play_id"], "skip")).json()
    assert (answer["state"], answer["bought"]) == ("done", 0)
    assert await moves(sessionmaker) == [] and await _orders(sessionmaker) == [("cancelled", 0)]
    late = await (await _act(web, body["play_id"], "all")).json()
    assert (late["state"], late["bought"]) == ("done", 0)  # the discount is gone for good


async def test_after_one_closing_gives_the_other_two_back(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(0, UNIT))
    await _act(web, body["play_id"], "one", 2)
    answer = await (await _act(web, body["play_id"], "skip")).json()
    assert (answer["state"], answer["bought"]) == ("done", 1)
    await asyncio.gather(*web.app[TASKS])
    assert sorted(await _orders(sessionmaker)) == [("cancelled", 0), ("delivered", 1)]


async def test_an_offer_left_open_goes_back_after_half_an_hour(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    async with sessionmaker() as session:
        then = utc_now() - sale.SALE_TIMEOUT - timedelta(minutes=1)
        await session.execute(
            update(SaleChest).where(SaleChest.play_id == body["play_id"]).values(created_at=then)
        )
        await session.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert "sale" not in last  # no longer offered to the page
    async with sessionmaker() as session:
        await sale.expire(Uow(session), utc_now())
    assert (await _row(sessionmaker, body["play_id"])).state == "done"
    assert await _orders(sessionmaker) == [("cancelled", 0)]


async def test_another_player_cannot_touch_the_chests(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=OTHER, first_name="Борис"))
        await uow.commit()
    resp = await _act(web, body["play_id"], "all", user=OTHER)
    assert resp.status == 400
    assert (await _row(sessionmaker, body["play_id"])).state == "held"


async def test_the_bought_videos_are_never_a_deck_to_sell_for_keys(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _won(web, sessionmaker)
    await give(sessionmaker, tries=(1, 9))
    await _act(web, body["play_id"], "all")
    resp = await choose(web, body["play_id"], sell=[1, 2, 3])
    assert resp.status != 200
    assert (await user_row(sessionmaker)).game_keys == 0


@pytest.mark.parametrize("why", ["coupon sector", "too few videos"])
async def test_the_coupon_when_chests_cannot_be_offered(
    web: TestClient, sessionmaker: async_sessionmaker, why: str
) -> None:
    body = await _won(
        web, sessionmaker, coupon=why == "coupon sector", links=2 if why == "too few videos" else 10
    )
    assert (body["coupon"], "sale" in body) == (True, False)
    assert body["product_name"] == "Купон 25%"
    assert body["offer"]["percent"] == 25 and await _orders(sessionmaker) == []


async def test_the_offered_videos_stay_until_bought(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await _game(sessionmaker, links=0)
    async with sessionmaker() as session:  # the channel's videos: only they go through the queue
        links = [f"https://t.me/c/1234567890/{n}" for n in range(40, 50)]
        await Uow(session).videos.add_links(links)
        await session.commit()
    resp = await play(web, game_id, tier_id, "sale-req-0001", deck=True)
    body = await resp.json()
    held = (await _row(sessionmaker, body["play_id"])).order_id
    shown = await web.post("/api/play/shown", headers=auth(), json={"order_id": held})
    assert shown.status == 200 and await _kept(sessionmaker) == 3
    await give(sessionmaker, tries=(1, 9))
    assert (await _act(web, body["play_id"], "all")).status == 200
    assert await _kept(sessionmaker) == 0
