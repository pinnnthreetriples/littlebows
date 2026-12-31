import asyncio
from datetime import UTC

import pytest
from sqlalchemy import func, select

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services.errors import Notice
from shop_bot.services.games.play import play
from shop_bot.services.user_admin import give_videos
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, buy, setup
from tests.unit.starter_game_fakes import NOW, award, expected, game, reset_locks
from tests.video_stock import delivered

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


@pytest.fixture(autouse=True)
def locks(monkeypatch):
    reset_locks(monkeypatch)


@pytest.mark.parametrize("count", [5, 6, 7, 8])
async def test_gifts_and_purchases_share_one_ordered_prefix_and_cross_its_boundary(
    sessionmaker, count
):
    await setup(sessionmaker, count=count)
    game_id, _, prize_id = await game(sessionmaker, count=2)
    _, first = await award(sessionmaker, game_id, "first")
    assert first == expected(count)[:2]
    assert await buy(sessionmaker) == expected(count)[2:3]
    async with sessionmaker() as session:
        uow = Uow(session)
        (await uow.games.prize(prize_id)).videos_count = count - 1
        await uow.commit()
    _, second = await award(sessionmaker, game_id, "second")
    assert second[: count - 3] == expected(count)[3:]
    assert len(second) == count - 1
    assert len(set(second)) == len(second)
    assert set(second[count - 3 :]) <= set(ORDINARY)
    async with sessionmaker() as session:
        plan = await session.get(VideoStarterPlan, BUYER)
        assert (plan.target_count, plan.next_position) == (count, count)
    await delivered(sessionmaker, BUYER)
    assert set(await buy(sessionmaker, count=8)) == set(ORDINARY)


async def test_two_purchased_and_three_won_finish_the_five_starter_videos(sessionmaker):
    await setup(sessionmaker)
    assert await buy(sessionmaker, count=2) == STARTER[:2]
    game_id, _, _ = await game(sessionmaker, count=3)
    result, links = await award(sessionmaker, game_id, "gift")
    assert result.videos == 3 and links == STARTER[2:5]
    assert set(await buy(sessionmaker)) <= set(ORDINARY)


async def test_all_games_and_admin_gifts_continue_the_same_cursor(sessionmaker):
    await setup(sessionmaker)
    given = []
    for kind in ("wheel", "mines"):
        game_id, _, _ = await game(sessionmaker, kind=kind)
        _, links = await award(sessionmaker, game_id, kind)
        given += links
    async with sessionmaker() as session:
        uow = Uow(session)
        order = await give_videos(uow, BUYER, 1)
        given += order.content.splitlines()
        await uow.commit()
    given += await buy(sessionmaker)
    assert given == STARTER[:4]


async def test_starter_only_stock_is_playable_then_exhaustion_preserves_the_try(sessionmaker):
    await setup(sessionmaker, ordinary=0)
    game_id, _, prize_id = await game(sessionmaker, count=2)
    assert (await award(sessionmaker, game_id, "one"))[1] == STARTER[:2]
    assert (await award(sessionmaker, game_id, "two"))[1] == STARTER[2:4]
    async with sessionmaker() as session:
        uow = Uow(session)
        before = (await uow.users.get(BUYER)).game_tries
        with pytest.raises(Notice, match="Призы закончились"):
            await play(uow, BUYER, game_id, "too-big", NOW, tz=UTC)
        assert (await uow.users.get(BUYER)).game_tries == before
        (await uow.games.prize(prize_id)).videos_count = 1
        await uow.commit()
    assert (await award(sessionmaker, game_id, "last"))[1] == STARTER[4:5]
    with pytest.raises(Notice, match="Призы закончились"):
        await award(sessionmaker, game_id, "empty")


@pytest.mark.parametrize("tries_prize", [False, True])
async def test_empty_or_try_prize_does_not_freeze_or_consume_the_starter_offer(
    sessionmaker, tries_prize
):
    await setup(sessionmaker)
    game_id, tier_id, _ = await game(sessionmaker, count=0)
    async with sessionmaker() as session:
        uow = Uow(session)
        prize = (await uow.games.prizes(tier_id))[0]
        prize.weight = 1_000_000
        prize.tries_count = 2 if tries_prize else 0
        await uow.games.add_prize(tier_id, 1, 1)
        await uow.commit()
    result, links = await award(sessionmaker, game_id, "not-a-video")
    assert result.videos == 0 and links == []
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await session.get(VideoStarterPlan, BUYER) is None
        assert await session.scalar(select(func.count()).select_from(VideoIssue)) == 0
        await uow.settings.set(COUNT, "6")
        for prize in await uow.games.prizes(tier_id):  # this play spends a bought try
            prize.weight = prize.paid_weight = 1 if prize.videos_count else 0
        await uow.commit()
    assert (await award(sessionmaker, game_id, "first-video"))[1] == STARTER[:1]
    async with sessionmaker() as session:
        assert (await session.get(VideoStarterPlan, BUYER)).target_count == 6


async def test_game_offer_stays_frozen_when_admin_edits_settings_or_switches_it_off(sessionmaker):
    await setup(sessionmaker)
    game_id, _, _ = await game(sessionmaker, count=2)
    assert (await award(sessionmaker, game_id, "start"))[1] == STARTER[:2]
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(COUNT, "2")
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(STARTER[::-1]))
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
    assert (await award(sessionmaker, game_id, "continue"))[1] == STARTER[2:4]
    assert await buy(sessionmaker) == STARTER[4:5]


async def test_interrupted_gift_rolls_back_the_plan_history_order_and_free_play(
    sessionmaker, monkeypatch
):
    await setup(sessionmaker)
    game_id, _, _ = await game(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        original = uow.deliveries.enqueue

        async def interrupted(*args, **kwargs):
            raise asyncio.CancelledError()

        monkeypatch.setattr(uow.deliveries, "enqueue", interrupted)
        with pytest.raises(asyncio.CancelledError):
            await play(uow, BUYER, game_id, "failed", NOW, tz=UTC)
        for model in (VideoIssue, VideoStarterPlan, GamePlay, Order):
            assert await session.scalar(select(func.count()).select_from(model)) == 0
        monkeypatch.setattr(uow.deliveries, "enqueue", original)
        result = await play(uow, BUYER, game_id, "retry", NOW, tz=UTC)
        assert (await uow.orders.get(result.order_id)).content == STARTER[0]
        assert result.free
