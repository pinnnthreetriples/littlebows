"""A held deck and the rest of the delivery: it does not hold back what the player buys, the order
it waits in is not his yet, and the tick that settles expired decks survives a broken one."""

import asyncio
from datetime import timedelta

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.db.models.videos import VideoLink
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.games import deck, peek
from shop_bot.services.lifetime import utc_now
from shop_bot.webapp.keys import TASKS
from tests.webapp.chest_helpers import pick, to_the_video
from tests.webapp.conftest import PLAYER, open_game
from tests.webapp.deck_helpers import age_play, give, play, sent
from tests.webapp.test_sale_chests import _act, _game, _kept

pytestmark = pytest.mark.usefixtures("new_game_on")
POSTS = ["https://t.me/c/1234567890/42", "https://t.me/c/1234567890/43"]


async def _deck(web: TestClient, game_id: int, tier_id: int, n: int = 1) -> dict:
    resp = await play(web, game_id, tier_id, f"deck-queue-{n:04d}", deck=True)
    body = await resp.json()
    assert resp.status == 200, body
    assert body["held"] is True
    return body


async def _starter_buyer(maker: async_sessionmaker) -> None:
    """The player has a starter plan: his orders go out strictly one after another."""
    async with maker() as session:
        link_id = await session.scalar(select(VideoLink.id).limit(1))
        assert link_id is not None
        session.add(VideoStarterPlan(user_id=PLAYER))
        await session.flush()
        session.add(VideoStarterItem(user_id=PLAYER, position=0, link_id=link_id))
        await session.commit()


async def test_a_held_deck_does_not_hold_back_what_the_player_buys(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, links=0, prizes=((2, 1),))
    async with sessionmaker() as session:  # channel posts: they go through the queue
        await Uow(session).videos.add_links(POSTS)
        await session.commit()
    held = await _deck(web, game_id, tier_id)
    await _starter_buyer(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        bought = Order(user_id=PLAYER, product_name="1 видео", price_cents=100, total_cents=100)
        bought.status, bought.source, bought.content = "delivered", "video", "https://mega.nz/b"
        await uow.deliveries.enqueue(await uow.orders.add(bought))
        await uow.commit()
        rows = list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))
        assert [row.order_id for row in rows] == [held["order_id"]] * 2 + [bought.id]
        assert await uow.deliveries.ids(utc_now() + timedelta(minutes=1)) == [rows[2].id]
    async with sessionmaker() as session:  # time is up: the deck is the player's
        await session.execute(update(GamePlay).values(deck_sold=0, deck_kept=2))
        await session.commit()
        later = utc_now() + timedelta(minutes=16)
        assert await Uow(session).deliveries.ids(later) == [rows[0].id]  # in order again


async def _bought(maker: async_sessionmaker) -> int:
    """The player buys a video in the shop; its order."""
    async with maker() as session:
        uow = Uow(session)
        order = Order(user_id=PLAYER, product_name="1 видео", price_cents=100, total_cents=100)
        order.status, order.source, order.content = "delivered", "video", POSTS[0]
        await uow.deliveries.enqueue(await uow.orders.add(order))
        await uow.commit()
        return order.id


async def _due(maker: async_sessionmaker) -> set[int]:
    """The orders whose videos leave for the chat now."""
    async with maker() as session:
        ids = await Uow(session).deliveries.ids(utc_now() + timedelta(minutes=1))
        rows = select(VideoDelivery.order_id).where(VideoDelivery.id.in_(ids))
        return set(await session.scalars(rows))


async def _offered(web: TestClient, maker: async_sessionmaker) -> int:
    """A buyer with a starter plan is offered three chests; the play's id."""
    game_id, tier_id = await _game(maker, links=0)
    async with maker() as session:  # channel posts: they go through the queue
        await Uow(session).videos.add_links([*POSTS, "https://t.me/c/1234567890/44"])
        await session.commit()
    body = await (await play(web, game_id, tier_id, "sale-queue-0001", deck=True)).json()
    assert body["sale"]["state"] == "held" and await _kept(maker) == 3
    await _starter_buyer(maker)
    return body["play_id"]


async def test_a_bought_chest_leaves_while_the_two_others_are_still_offered(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    play_id = await _offered(web, sessionmaker)
    await give(sessionmaker, tries=(0, 9))
    assert (await (await _act(web, play_id, "one", 0)).json())["state"] == "rest"
    async with sessionmaker() as session:
        bought = select(Order.id).where(Order.user_id == PLAYER, Order.status == "delivered")
        paid = set(await session.scalars(bought))
    assert len(paid) == 1 and await _due(sessionmaker) == paid and await _kept(sessionmaker) == 2


async def test_an_offer_nobody_answered_does_not_hold_back_a_purchase(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    await _offered(web, sessionmaker)
    paid = await _bought(sessionmaker)
    assert await _due(sessionmaker) == {paid}


async def test_the_two_videos_beside_the_free_chest_do_not_hold_back_a_purchase(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(settings.DEFAULTS, peek.SWITCH, "1")
    body = await to_the_video(web, sessionmaker)
    answer = await (await pick(web, body["play_id"], "one", 1)).json()
    assert answer["rest"] == "held" and await _kept(sessionmaker) == 2
    await asyncio.gather(*web.app[TASKS])
    paid = await _bought(sessionmaker)
    assert await _due(sessionmaker) == {body["order_id"]}  # the free video is his: it goes first
    async with sessionmaker() as session:
        free = VideoDelivery.order_id == body["order_id"]
        await session.execute(update(VideoDelivery).where(free).values(status="sent"))
        await session.commit()
    assert await _due(sessionmaker) == {paid}


async def test_a_held_order_with_nothing_queued_is_not_the_players_yet(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    held = await _deck(web, game_id, tier_id)  # plain links: nothing goes through the queue
    async with sessionmaker() as session:
        order = await session.get(Order, held["order_id"])
        assert order is not None and order.status == "pending"


async def test_a_held_play_whose_order_is_gone_is_settled_with_nothing_kept(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    held = await _deck(web, game_id, tier_id)
    await age_play(sessionmaker, held["play_id"], 16)
    async with sessionmaker() as session:
        await session.execute(update(GamePlay).values(order_id=None))
        await session.commit()
    async with sessionmaker() as session:
        await deck.settle_expired(Uow(session), bot, sessionmaker, config)
        row = await session.get(GamePlay, held["play_id"])
        assert row is not None and (row.deck_sold, row.deck_kept) == (0, 0)
        assert await Uow(session).games.expired_holds(utc_now()) == []
    assert await sent(web, bot) == []


async def test_a_banned_players_deck_waits_until_he_is_let_back(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    """A refund bans its player: the videos he won with that money do not come by themselves."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    held = await _deck(web, game_id, tier_id)
    await age_play(sessionmaker, held["play_id"], 16)
    for banned, kept in ((True, None), (False, 2)):
        async with sessionmaker() as session:
            uow = Uow(session)
            await uow.users.set_banned(PLAYER, banned)
            await uow.commit()
            await deck.settle_expired(uow, bot, sessionmaker, config)
        async with sessionmaker() as session:
            row = await session.get(GamePlay, held["play_id"])
            assert row is not None and row.deck_kept == kept
        assert len(await sent(web, bot)) == (0 if banned else 1)


async def test_a_banned_players_won_channel_posts_wait_in_the_queue(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """They leave by the queue, not by the tick that settles expired decks."""
    game_id, tier_id = await open_game(sessionmaker, links=0, prizes=((2, 1),))
    async with sessionmaker() as session:
        await Uow(session).videos.add_links(POSTS)
        await session.commit()
    await _deck(web, game_id, tier_id)
    later = utc_now() + timedelta(minutes=16)
    for banned in (True, False):
        async with sessionmaker() as session:
            uow = Uow(session)
            await uow.users.set_banned(PLAYER, banned)
            await uow.commit()
            rows = list(await session.scalars(select(VideoDelivery.id).order_by(VideoDelivery.id)))
            assert await uow.deliveries.ids(later) == ([] if banned else rows)
            assert await uow.deliveries.claim(rows[0], later, "tok") is not banned


async def test_one_broken_deck_does_not_stop_the_others(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),), tries=1)
    first, second = [await _deck(web, game_id, tier_id, n) for n in (1, 2)]
    for body in (first, second):
        await age_play(sessionmaker, body["play_id"], 16)
    release = deck._release

    async def broken(uow: Uow, order: Order, now) -> None:
        if order.id == first["order_id"]:
            raise RuntimeError("broken deck")
        await release(uow, order, now)

    monkeypatch.setattr(deck, "_release", broken)
    async with sessionmaker() as session:
        await deck.settle_expired(Uow(session), bot, sessionmaker, config)
    async with sessionmaker() as session:
        settled = {p.id: p.deck_sold for p in await session.scalars(select(GamePlay))}
    assert settled == {first["play_id"]: None, second["play_id"]: 0}  # the first: next tick
    assert f"play {first['play_id']} was not settled" in caplog.text
    [text] = await sent(web, bot)
    assert len(text.splitlines()) >= 2


async def test_a_deck_whose_videos_started_going_out_can_no_longer_be_sold(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """The choice was asked a moment before the hold ended, but the dispatcher took a video out of
    the queue first (it waited for the writer lock): selling it would give a key for a video the
    player gets anyway."""
    game_id, tier_id = await open_game(sessionmaker, links=0, prizes=((2, 1),))
    async with sessionmaker() as session:  # channel posts: they go through the queue
        await Uow(session).videos.add_links(POSTS)
        await session.commit()
    held = await _deck(web, game_id, tier_id)
    async with sessionmaker() as session:  # the hold is over for the dispatcher
        uow = Uow(session)
        row = await session.scalar(select(VideoDelivery).order_by(VideoDelivery.id).limit(1))
        assert row is not None
        assert await uow.deliveries.claim(row.id, row.next_attempt_at, "tok")
        await uow.commit()
    async with sessionmaker() as session:
        uow = Uow(session)
        play_row = await session.get(GamePlay, held["play_id"])
        assert play_row is not None and play_row.held_at is not None
        asked = play_row.held_at + timedelta(minutes=14, seconds=59)  # still within the hold
        cards = [card["id"] for card in held["cards"]]
        with pytest.raises(Notice):
            await deck.choose(uow, PLAYER, held["play_id"], cards, asked)
    async with sessionmaker() as session:
        user = await session.get(User, PLAYER)
        assert user is not None and user.game_keys == 0
