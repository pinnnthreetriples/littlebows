"""A won deck of videos: held for the player's choice, sold for keys, or kept."""

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import video_dispatch
from shop_bot.services.games.deck import settle_expired
from shop_bot.services.lifetime import utc_now
from tests.video_stock import stock
from tests.webapp.conftest import LINKS, PLAYER, auth, open_game
from tests.webapp.deck_helpers import age_play, choose, issues, play, sent, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")

OLD_KEYS = {
    "play_id",
    "prize_id",
    "order_id",
    "game_id",
    "tier_id",
    "videos",
    "won_tries",
    "discount",
    "product_name",
    "price_cents",
    "free",
    "tries",
    "rarity",
    "params",
    "streak_bonus",
    "streak_days",
    "offer",
}


async def _deck(
    web: TestClient, maker: async_sessionmaker, videos: int = 3, links: int = 10
) -> dict:
    game_id, tier_id = await open_game(maker, links=links, prizes=((videos, 1),))
    resp = await play(web, game_id, tier_id, deck=True)
    assert resp.status == 200
    return await resp.json()


async def _order(maker: async_sessionmaker, order_id: int) -> Order:
    async with maker() as session:
        order = await session.get(Order, order_id)
        assert order is not None
        return order


async def test_a_play_without_deck_is_what_it_was(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    body = await (await play(web, game_id, tier_id)).json()
    assert set(body) == OLD_KEYS | {
        "stars_balance",
        "keys",
        "gifts_spent",
        "sector",
        "price_stars",
        "coupon",
        "streak_gift",
    }  # no `held`, no `cards`
    [text] = await sent(web, bot)
    assert len(set(LINKS) & set(text.splitlines())) == 2


async def test_deck_true_on_a_prize_without_videos_holds_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((0, 10**9), (1, 1)))
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    assert (
        set(body)
        == OLD_KEYS
        | {"stars_balance", "keys", "gifts_spent", "sector", "price_stars", "coupon", "streak_gift"}
        and body["order_id"] is None
    )


async def test_a_deck_is_held_and_the_page_cannot_release_it(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await _deck(web, sessionmaker)
    assert body["held"] is True and body["videos"] == 3
    assert [card["name"] for card in body["cards"]] == ["Видео №1", "Видео №2", "Видео №3"]
    assert len({card["id"] for card in body["cards"]}) == 3
    shown = {"order_id": body["order_id"], "play_id": body["play_id"]}
    assert (await web.post("/api/play/shown", headers=auth(), json=shown)).status == 200
    assert await sent(web, bot) == []  # neither /shown nor the 30-second wait sends it
    again = await (await play(web, body["game_id"], body["tier_id"], deck=True)).json()
    assert again["held"] is True and again["cards"] == body["cards"]  # a replay shows the deck


async def test_a_held_deck_stays_in_the_queue_until_its_time_is_up(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, links=0, prizes=((1, 1),))
    async with sessionmaker() as db:
        await stock(Uow(db), ["https://t.me/c/1234567890/42"])
        await db.commit()
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    shown = {"order_id": body["order_id"]}
    await web.post("/api/play/shown", headers=auth(), json=shown)
    assert await video_dispatch.dispatch(bot, sessionmaker) == 0
    async with sessionmaker() as db:
        item = await db.scalar(select(VideoDelivery))
        assert item is not None and item.next_attempt_at > utc_now().replace(microsecond=0)


async def test_selling_some_gives_keys_and_delivers_the_rest(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await _deck(web, sessionmaker)
    sold = body["cards"][0]["id"]
    resp = await choose(web, body["play_id"], [sold])
    assert resp.status == 200 and await resp.json() == {"keys": 1, "sold": 1, "kept": 2}
    [text] = await sent(web, bot)
    assert len(set(LINKS) & set(text.splitlines())) == 2
    order = await _order(sessionmaker, body["order_id"])
    assert len(order.content.splitlines()) == 2 and order.status == "delivered"
    assert (await user_row(sessionmaker)).game_keys == 1
    assert await issues(sessionmaker) == 2  # the sold video is no longer the player's


async def test_a_sold_video_can_be_won_or_bought_again(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _deck(web, sessionmaker, links=3)  # the whole archive is in the deck
    await choose(web, body["play_id"], [body["cards"][0]["id"]])
    kept = (await _order(sessionmaker, body["order_id"])).content.splitlines()
    async with sessionmaker() as session:
        [again] = await Uow(session).videos.pick(PLAYER, 1)
    assert again.url in LINKS[:3] and again.url not in kept  # exactly the sold one is free again


async def test_selling_everything_cancels_the_order_and_sends_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await _deck(web, sessionmaker)
    resp = await choose(web, body["play_id"], [card["id"] for card in body["cards"]])
    assert await resp.json() == {"keys": 3, "sold": 3, "kept": 0}
    assert await sent(web, bot) == []
    order = await _order(sessionmaker, body["order_id"])
    assert (order.status, order.total_cents) == ("cancelled", 0)
    assert await issues(sessionmaker) == 0


async def test_keeping_everything_delivers_everything_with_no_keys(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await _deck(web, sessionmaker)
    resp = await choose(web, body["play_id"], [])
    assert await resp.json() == {"keys": 0, "sold": 0, "kept": 3}
    [text] = await sent(web, bot)
    assert len(set(LINKS) & set(text.splitlines())) == 3


async def test_a_repeated_choice_gives_the_same_answer_and_changes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await _deck(web, sessionmaker)
    sold = [body["cards"][0]["id"]]
    first = await (await choose(web, body["play_id"], sold)).json()
    again = await (await choose(web, body["play_id"], sold)).json()
    other = await (await choose(web, body["play_id"], [c["id"] for c in body["cards"]])).json()
    assert first == again == other == {"keys": 1, "sold": 1, "kept": 2}
    assert (await user_row(sessionmaker)).game_keys == 1
    assert len(await sent(web, bot)) == 1  # delivered once


async def test_another_player_cannot_choose_for_the_deck(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _deck(web, sessionmaker)
    resp = await choose(web, body["play_id"], [body["cards"][0]["id"]], user_id=PLAYER + 1)
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert (await user_row(sessionmaker)).game_keys == 0
    assert (await choose(web, body["play_id"], [])).status == 200  # the owner still can


async def test_an_unknown_card_is_a_notice_and_changes_nothing(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _deck(web, sessionmaker)
    for sell in ([999999], [body["cards"][0]["id"], 999999]):
        resp = await choose(web, body["play_id"], sell)
        assert resp.status == 400 and (await resp.json())["error"] == "notice"
    assert (await user_row(sessionmaker)).game_keys == 0 and await issues(sessionmaker) == 3
    assert (await choose(web, body["play_id"], [])).status == 200  # still waiting


async def test_a_play_that_was_not_held_cannot_be_chosen(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    body = await (await play(web, game_id, tier_id)).json()
    for play_id in (body["play_id"], 424242):
        resp = await choose(web, play_id, [])
        assert resp.status == 400 and (await resp.json())["error"] == "notice"


async def test_a_malformed_choice_is_a_notice(web: TestClient) -> None:
    for body in (
        {"sell": []},
        {"play_id": 1},
        {"play_id": 1, "sell": "1"},
        {"play_id": 1, "sell": ["a"]},
    ):
        resp = await web.post("/api/play/choose", headers=auth(), json=body)
        assert resp.status == 400


async def test_the_deck_is_offered_again_after_a_reload(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await _deck(web, sessionmaker)
    await age_play(sessionmaker, body["play_id"], 12)  # older than the replay window, still held
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["held"] is True and last["cards"] == body["cards"]
    await choose(web, body["play_id"], [])
    assert await (await web.get("/api/plays/last", headers=auth())).json() is None


async def test_an_unanswered_deck_is_delivered_in_full_with_no_keys(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    body = await _deck(web, sessionmaker)
    await age_play(sessionmaker, body["play_id"], 5)
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    assert await sent(web, bot) == []  # not yet
    await age_play(sessionmaker, body["play_id"], 16)
    resp = await choose(web, body["play_id"], [body["cards"][0]["id"]])  # too late
    assert resp.status == 400 and (await resp.json())["error"] == "notice"
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    [text] = await sent(web, bot)
    assert len(set(LINKS) & set(text.splitlines())) == 3
    assert (await user_row(sessionmaker)).game_keys == 0
    async with sessionmaker() as session:
        row = await session.scalar(select(GamePlay))
        assert row is not None and (row.deck_sold, row.deck_kept) == (0, 3)
    again = await choose(web, body["play_id"], [])  # a late tap gets the settled answer
    assert await again.json() == {"keys": 0, "sold": 0, "kept": 3}
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    assert len(await sent(web, bot)) == 1  # settled once
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last is None or "held" not in last
