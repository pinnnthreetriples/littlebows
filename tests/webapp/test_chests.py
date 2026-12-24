"""The three chests: a one-video win (the newbie's scenario video and any other) as a choice of one
free chest, the others for tries, or a key; held like a deck, settled once, the first video when
time runs out."""

import json
from datetime import timedelta

import pytest
from aiogram import Bot
from aiohttp.test_utils import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos import settings
from shop_bot.repos.uow import Uow
from shop_bot.services.games.deck import settle_expired
from shop_bot.services.lifetime import utc_now
from shop_bot.services.video_dispatch import dispatch
from tests.limits_off import set_enabled
from tests.unit.starter_fakes import STARTER, setup
from tests.webapp.chest_helpers import TWO, chest_row, owned, pick, to_the_video
from tests.webapp.conftest import auth, open_game
from tests.webapp.deck_helpers import age_play, choose, give, moves, play, sent, user_row

pytestmark = pytest.mark.usefixtures("new_game_on")
OFFER = "🎉 Анна, видео твоё!"


async def test_the_video_comes_as_three_closed_chests(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert body["held"] is True and "cards" not in body
    assert body["chests"]["count"] == 3 and body["chests"]["price"] == TWO
    assert 0 < body["chests"]["left"] <= 15 * 60
    assert not any(url in json.dumps(body) for url in STARTER)  # the page cannot peek
    lines, status, mine = await owned(sessionmaker, body["order_id"])
    assert len(set(lines)) == 3 and set(lines) <= set(STARTER[:3]) and status == "delivering"
    shown = {"order_id": body["order_id"], "play_id": body["play_id"]}
    assert (await web.post("/api/play/shown", headers=auth(), json=shown)).status == 200
    assert await sent(web, bot) == []  # nothing leaves before the choice
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["chests"] == body["chests"] | {"left": last["chests"]["left"]}


async def test_one_chest_is_free_and_the_others_go_back(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    before, _, _ = await owned(sessionmaker, body["order_id"])
    resp = await pick(web, body["play_id"], "one", 1)
    answer = await resp.json()
    assert resp.status == 200 and answer["outcome"] == "one" and answer["chest"] == 1
    lines, status, mine = await owned(sessionmaker, body["order_id"])
    assert lines == [before[1]] and mine == 1 and status != "cancelled"
    texts = await sent(web, bot)
    assert texts[-1].startswith(OFFER)  # the scenario's offer follows the choice
    again = await (await pick(web, body["play_id"], "sell")).json()
    assert again["outcome"] == "one" and (await user_row(sessionmaker)).game_keys == 0
    assert await sent(web, bot) == texts  # a repeat changes and sends nothing


async def test_open_all_takes_the_tries_once(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    resp = await pick(web, body["play_id"], "all")
    assert resp.status == 400 and (await resp.json())["error"] == "no_tries"
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None  # still waiting
    await give(sessionmaker, stars=200, tries=(2, 5))
    both = [await pick(web, body["play_id"], "all") for _ in range(2)]  # a tap and its repeat
    answers = [await r.json() for r in both]
    assert all(r.status == 200 for r in both) and {a["outcome"] for a in answers} == {"all"}
    assert [a["tries"] for a in answers] == [1, 1]
    row = await user_row(sessionmaker)
    assert (row.bonus_tries, row.game_tries) == (0, 1)  # the won ones first
    assert row.game_stars == 200 and await moves(sessionmaker) == []  # the won stars are left
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert len(lines) == 3 and mine == 3
    chest = await chest_row(sessionmaker, body["play_id"])
    assert (chest.paid_tries, chest.paid_bought, chest.paid) == (TWO, 4, 0)
    assert (await sent(web, bot))[-1].startswith(OFFER)


@pytest.mark.parametrize("shown", [None, 120, TWO - 1])
async def test_a_page_that_shows_another_price_pays_nothing(
    web: TestClient, sessionmaker: async_sessionmaker, shown: int | None
) -> None:
    """A page opened before the prices were in tries names none, or the stars."""
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 200))
    resp = await pick(web, body["play_id"], "all", price=shown)
    assert resp.status == 409 and (await resp.json())["error"] == "price_changed"
    assert (await user_row(sessionmaker)).game_tries == 200
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None


async def test_chests_from_before_the_prices_in_tries_take_todays_price(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    async with sessionmaker() as session:
        await session.execute(update(NewbieChest).values(price=120, price_tries=None))
        await Uow(session).settings.set("video_price_tries", "4")
        await session.commit()
    last = await (await web.get("/api/plays/last", headers=auth())).json()
    assert last["chests"]["price"] == 8
    await give(sessionmaker, tries=(0, 8))
    assert (await pick(web, body["play_id"], "all", price=8)).status == 200
    assert (await user_row(sessionmaker)).game_tries == 0


async def test_selling_gives_one_key_and_no_video(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    body = await to_the_video(web, sessionmaker)
    answer = await (await pick(web, body["play_id"], "sell")).json()
    assert answer["outcome"] == "sell" and answer["keys"] == 1
    _, status, mine = await owned(sessionmaker, body["order_id"])
    assert status == "cancelled" and mine == 0
    assert [t for t in await sent(web, bot) if not t.startswith(OFFER)] == []
    assert (await sent(web, bot))[-1].startswith(OFFER)


async def test_time_up_gives_the_first_video(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    before, _, _ = await owned(sessionmaker, body["order_id"])
    await age_play(sessionmaker, body["play_id"], 16)
    late = await pick(web, body["play_id"], "one", 2)
    assert late.status == 400 and "первое видео" in (await late.json())["message"]
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    lines, _, mine = await owned(sessionmaker, body["order_id"])
    assert lines == before[:1] and mine == 1
    assert (await chest_row(sessionmaker, body["play_id"])).outcome == "late"
    answer = await (await pick(web, body["play_id"], "all")).json()
    assert answer["outcome"] == "late"  # settled: the answer, not a charge


async def test_a_chest_is_not_a_deck_and_a_bad_chest_is_refused(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker)
    assert (await choose(web, body["play_id"], [])).status == 400
    assert (await pick(web, body["play_id"], "one", 3)).status == 400
    assert (await pick(web, body["play_id"], "one")).status == 400
    assert (await pick(web, body["play_id"], "open")).status == 400
    assert (await pick(web, body["play_id"], "one", 0, user_id=7002)).status == 400
    assert (await chest_row(sessionmaker, body["play_id"])).outcome is None


async def test_fewer_than_three_gifts_give_three_videos_as_a_purchase_would(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    body = await to_the_video(web, sessionmaker, gifts=2)
    assert body["chests"]["count"] == 3 and "cards" not in body
    lines, _, _ = await owned(sessionmaker, body["order_id"])
    assert len(set(lines)) == 3


async def _no_scenarios(maker: async_sessionmaker) -> None:
    async with maker() as session:
        uow = Uow(session)
        for scenario in await uow.scenarios.scenarios():
            await set_enabled(uow, scenario.id, False)
        await uow.commit()


async def test_every_one_video_win_comes_as_chests(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """Not only the newbie's scenario video (owner 2026-12-17): any player, every time."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),), tries=1)
    await _no_scenarios(sessionmaker)
    for n in range(2):
        resp = await play(web, game_id, tier_id, request_id=f"every-req-{n:04d}", deck=True)
        body = await resp.json()
        assert resp.status == 200 and body["chests"]["count"] == 3, body
        lines, _, _ = await owned(sessionmaker, body["order_id"])
        assert len(set(lines)) == 3
        assert (await pick(web, body["play_id"], "one", 2)).status == 200


async def test_fewer_than_three_videos_give_the_video_as_before(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),), links=2)
    await _no_scenarios(sessionmaker)
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    assert "chests" not in body and len(body["cards"]) == 1


async def test_a_bigger_win_is_a_deck_not_chests(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((2, 1),))
    await _no_scenarios(sessionmaker)
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    assert "chests" not in body and len(body["cards"]) == 2


async def test_a_player_who_had_every_video_still_gets_chests(
    web: TestClient, sessionmaker: async_sessionmaker
) -> None:
    """No one card (owner 2026-12-20): all three his, the next win is chests again."""
    game_id, tier_id = await open_game(sessionmaker, prizes=((1, 1),), links=3, tries=1)
    await _no_scenarios(sessionmaker)
    await give(sessionmaker, tries=(0, 20))
    first = await (await play(web, game_id, tier_id, request_id="had-all-1", deck=True)).json()
    assert first["chests"]["count"] == 3
    assert (await pick(web, first["play_id"], "all", None)).status == 200
    again = await (await play(web, game_id, tier_id, request_id="had-all-2", deck=True)).json()
    assert again["chests"]["count"] == 3, again
    lines, _, _ = await owned(sessionmaker, again["order_id"])
    assert len(set(lines)) == 3


async def test_the_choice_is_404_while_the_new_game_is_off(
    web: TestClient, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = await to_the_video(web, sessionmaker)
    monkeypatch.setitem(settings.DEFAULTS, "new_games_enabled", "0")
    assert (await pick(web, body["play_id"], "one", 0)).status == 404


@pytest.mark.parametrize(("action", "chest"), [("one", 1), ("all", None), ("sell", None)])
async def test_the_choice_brings_the_newbie_offer_at_once(
    web: TestClient, sessionmaker: async_sessionmaker, action: str, chest: int | None
) -> None:
    """The scenario ended at the play: its answer and the choice's both carry the offer (the
    lobby's badge right away), the same as the state's."""
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 20))
    answer = await (await pick(web, body["play_id"], action, chest)).json()
    state = await (await web.get("/api/state", headers=auth())).json()
    assert answer["offer"] is not None and answer["offer"]["percent"] > 0
    assert answer["offer"]["percent"] == state["offer"]["percent"] == body["offer"]["percent"]
    again = await (await pick(web, body["play_id"], "sell")).json()  # a repeat: the same offer
    assert again["offer"]["percent"] == answer["offer"]["percent"]


async def _hold_ends(maker: async_sessionmaker, body: dict) -> None:
    """The 15 minutes are over: the queue's rows fall due the moment the hold ends."""
    await age_play(maker, body["play_id"], 16)
    async with maker() as session:
        await session.execute(
            update(VideoDelivery)
            .where(VideoDelivery.order_id == body["order_id"])
            .values(next_attempt_at=utc_now() - timedelta(seconds=1))
        )
        await session.commit()


async def _rows(maker: async_sessionmaker, order_id: int) -> tuple[int, int, int]:
    """The order's queue: (taken by the dispatcher, back in the archive, all rows). Taken is sent
    or tried (the test's bot answers the video later, so a taken row may be waiting to retry)."""
    async with maker() as session:
        stmt = select(VideoDelivery).where(VideoDelivery.order_id == order_id)
        rows = list(await session.scalars(stmt))
    taken = sum(row.status == "sent" or row.attempts > 0 for row in rows)
    return taken, sum(row.status == "cancelled" for row in rows), len(rows)


async def test_the_dispatcher_before_the_tick_sends_nothing_until_the_choice(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    await _hold_ends(sessionmaker, body)
    for _ in range(2):
        assert await dispatch(bot, sessionmaker) == 0
    assert await _rows(sessionmaker, body["order_id"]) == (0, 0, 3)
    async with sessionmaker() as session:
        deliveries = Uow(session).deliveries
        assert await deliveries.ids(utc_now()) == []
        assert not await deliveries.claim(1, utc_now(), "direct")  # not even by hand
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    await sent(web, bot)
    await dispatch(bot, sessionmaker)  # the settling woke it: whatever is left is due at once
    assert await _rows(sessionmaker, body["order_id"]) == (1, 0, 1)  # one video, two back
    _, _, mine = await owned(sessionmaker, body["order_id"])
    assert mine == 1


async def test_the_tick_before_the_dispatcher_sends_exactly_one(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    body = await to_the_video(web, sessionmaker)
    await _hold_ends(sessionmaker, body)
    async with sessionmaker() as session:
        await settle_expired(Uow(session), bot, sessionmaker, config)
    await sent(web, bot)
    for _ in range(3):
        await dispatch(bot, sessionmaker)
    assert await _rows(sessionmaker, body["order_id"]) == (1, 0, 1)


@pytest.mark.parametrize(("action", "chest", "taken"), [("one", 2, 1), ("all", None, 1)])
async def test_a_choice_sends_its_videos_at_once(
    web: TestClient,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    action: str,
    chest: int | None,
    taken: int,
) -> None:
    body = await to_the_video(web, sessionmaker)
    await give(sessionmaker, tries=(0, 20))
    assert (await pick(web, body["play_id"], action, chest)).status == 200
    await sent(web, bot)
    done, _, total = await _rows(sessionmaker, body["order_id"])
    assert done >= taken and total == (1 if action == "one" else 3)


async def test_an_ordinary_deck_leaves_in_full_after_its_hold(
    web: TestClient, sessionmaker: async_sessionmaker, bot: Bot
) -> None:
    game_id, tier_id = await open_game(sessionmaker, prizes=((3, 1),))
    await setup(sessionmaker)  # a starter buyer: his videos go through the queue
    body = await (await play(web, game_id, tier_id, deck=True)).json()
    await _hold_ends(sessionmaker, body)
    async with sessionmaker() as session:  # no chests: due, the next ones follow in order
        assert len(await Uow(session).deliveries.ids(utc_now())) == 1
    await dispatch(bot, sessionmaker)
    taken, _, total = await _rows(sessionmaker, body["order_id"])
    assert taken >= 1 and total == 3
