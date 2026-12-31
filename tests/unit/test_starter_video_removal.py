import asyncio
from types import SimpleNamespace

import pytest

from shop_bot.db.models.video_starter import VideoStarterPlan
from shop_bot.handlers.admin.video_starter import toggle
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import remember
from shop_bot.repos.video_removal import VideoRemovalBlocked
from shop_bot.repos.video_starter import COUNT, ENABLED
from shop_bot.services.fulfil import deliver
from shop_bot.services.video_starter import capacity, pick
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, buy, setup
from tests.unit.test_starter_plan_repair import items, open_then_pay_broken

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


async def test_enabled_offer_blocks_entire_batch_including_an_alias(sessionmaker):
    await setup(sessionmaker)
    alias = "https://t.me/starter_alias/3"
    async with sessionmaker() as session:
        uow = Uow(session)
        first = (await uow.video_starter.resolve([STARTER[0]]))[0]
        await remember(session, {alias: first.id})
        await uow.commit()
        with pytest.raises(VideoRemovalBlocked) as blocked:
            await uow.videos.remove_links([ORDINARY[0], alias])
        assert (blocked.value.offer_videos, blocked.value.buyers) == (1, 0)
        await uow.rollback()
        assert await uow.videos.count() == 8
        assert await capacity(uow, BUYER) == 13
        assert await uow.settings.get_bool(ENABLED)
        assert all(v.active for v in await uow.video_starter.resolve([ORDINARY[0], STARTER[0]]))


async def test_disabled_offer_still_protects_unfinished_personal_positions(sessionmaker):
    await setup(sessionmaker)
    await buy(sessionmaker)
    await buy(sessionmaker, user_id=BUYER + 1)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.video_starter.set_sequence([])
        await uow.commit()
        with pytest.raises(VideoRemovalBlocked) as blocked:
            await uow.videos.remove_links(STARTER[1:3])
        assert (blocked.value.offer_videos, blocked.value.buyers) == (0, 2)
        await uow.rollback()
        assert await capacity(uow, BUYER) == 12
    assert await buy(sessionmaker) == STARTER[1:2]


async def test_disabled_offer_protects_repaired_slots_for_paid_plan_without_snapshot(filedb):
    invoice_id = await open_then_pay_broken(filedb)
    async with filedb() as session:
        uow = Uow(session)
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(STARTER))
        await uow.settings.set(COUNT, "2")
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        assert await items(session) == []
        # The paid target is 6; its last position is needed even beyond today's offer count.
        with pytest.raises(VideoRemovalBlocked) as blocked:
            await uow.videos.remove_links(STARTER[-1:])
        assert (blocked.value.offer_videos, blocked.value.buyers) == (0, 1)
        await uow.rollback()
        result = await deliver(uow, invoice_id)
        assert (await uow.orders.get(result.order_id)).content == STARTER[0]
        assert len(await items(session)) == 6


async def test_positions_outside_offer_and_consumed_personal_positions_can_be_removed(sessionmaker):
    await setup(sessionmaker)
    await buy(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        # N=5: the sixth configured video is not a promised position for either buyer.
        assert await uow.videos.remove_links(STARTER[5:6]) == 1
        await uow.settings.set(ENABLED, "0")
        assert await uow.videos.remove_links(STARTER[:1]) == 1
        await uow.commit()
        assert await capacity(uow, BUYER) == 12


@pytest.mark.parametrize("target_count,next_position,start", [(0, 0, 0), (1, 0, 1), (5, 5, 0)])
async def test_finished_plans_and_positions_outside_target_do_not_protect_videos(
    sessionmaker, target_count, next_position, start
):
    await setup(sessionmaker)
    await buy(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        plan = await session.get(VideoStarterPlan, BUYER)
        plan.target_count = target_count
        plan.next_position = next_position
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
        assert await uow.videos.remove_links(STARTER[start:5]) == 5 - start
        await uow.commit()


@pytest.mark.parametrize("action", ["activate", "snapshot"])
async def test_delete_rechecks_offer_and_personal_plans_after_the_writer_lock(
    filedb, monkeypatch, action
):
    await setup(filedb)
    async with filedb() as first, filedb() as second:
        one, two = Uow(first), Uow(second)
        await one.settings.set(ENABLED, "0")
        await one.commit()
        assert not await two.settings.get_bool(ENABLED)
        await toggle(SimpleNamespace(uow=one))
        if action == "snapshot":
            await one.users.touch(BUYER, None, "Buyer", None)
            await pick(one, BUYER, 1)
            await one.settings.set(ENABLED, "0")
            await one.flush()
        entered = asyncio.Event()
        original = second.execute

        async def observed_execute(*args, **kwargs):
            entered.set()
            return await original(*args, **kwargs)

        monkeypatch.setattr(second, "execute", observed_execute)
        task = asyncio.create_task(two.videos.remove_links(STARTER[1:2]))
        await asyncio.wait_for(entered.wait(), 3)
        assert not task.done()
        await one.commit()
        with pytest.raises(VideoRemovalBlocked) as blocked:
            await asyncio.wait_for(task, 5)
        assert (blocked.value.offer_videos, blocked.value.buyers) == (
            (1, 0) if action == "activate" else (0, 1)
        )
        await two.rollback()
