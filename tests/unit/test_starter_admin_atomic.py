import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from aiogram.types import Chat, Message

from shop_bot.db.models.content import Setting
from shop_bot.handlers.admin.video_starter import append_video, change_count, save_order, toggle
from shop_bot.handlers.admin.video_starter_inputs import import_videos
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.errors import Notice
from tests.unit.starter_fakes import CHANNEL_ID, setup


def ctx(uow, bot=None):
    return SimpleNamespace(uow=uow, bot=bot)


async def edit(context, action):
    if action == "order":
        await save_order(context, "3,1,5,2,6")
    else:
        await change_count(context, 6)


@pytest.mark.parametrize("first_action", ["order", "count"])
async def test_valid_competing_edits_recheck_after_lock(filedb, first_action):
    await setup(filedb)
    async with filedb() as first, filedb() as second:
        one, two = Uow(first), Uow(second)
        # Keep ORM settings alive: the second request must refresh these cached objects.
        cached = [await second.get(Setting, key) for key in (CHANNEL, COUNT, ENABLED)]
        assert cached
        await edit(ctx(one), first_action)
        entered = asyncio.Event()
        original = two.video_starter.lock_offer

        async def observed_lock():
            entered.set()
            await original()

        two.video_starter.lock_offer = observed_lock
        other = "count" if first_action == "order" else "order"
        task = asyncio.create_task(edit(ctx(two), other))
        await asyncio.wait_for(entered.wait(), 3)
        assert not task.done()
        await one.commit()
        with pytest.raises(Notice, match="не менее 6"):
            await asyncio.wait_for(task, 5)
        async with filedb() as check:
            uow = Uow(check)
            count = await uow.settings.get_int(COUNT)
            assert await uow.settings.get_bool(ENABLED)
            assert count <= len(await uow.video_starter.sequence())
            assert count == (5 if first_action == "order" else 6)
            # A rejected edit has released its writer before the error reply is sent.
            await asyncio.wait_for(uow.video_starter.lock_offer(), 3)
            await uow.rollback()


async def test_append_waits_before_reading_and_preserves_both_additions(filedb):
    await setup(filedb)
    async with filedb() as first, filedb() as second:
        one, two = Uow(first), Uow(second)
        await one.settings.set(ENABLED, "0")
        links = await one.video_starter.sequence()
        ids = [v.id for v in links[:2]]
        await one.video_starter.set_sequence([])
        await one.commit()
        await append_video(ctx(one), ids[0])
        entered = asyncio.Event()
        original = two.video_starter.lock_offer

        async def observed_lock():
            entered.set()
            await original()

        two.video_starter.lock_offer = observed_lock
        task = asyncio.create_task(append_video(ctx(two), ids[1]))
        await asyncio.wait_for(entered.wait(), 3)
        assert not task.done()
        await one.commit()
        await asyncio.wait_for(task, 5)
        await two.commit()
        assert [v.id for v in await two.video_starter.sequence()] == ids


async def test_toggle_rechecks_disabled_offer_after_channel_change(filedb):
    await setup(filedb)
    async with filedb() as first, filedb() as second:
        one, two = Uow(first), Uow(second)
        await one.settings.set(ENABLED, "0")
        await one.commit()
        cached = [await second.get(Setting, key) for key in (CHANNEL, ENABLED)]
        assert cached[0].value == str(CHANNEL_ID)
        await one.video_channels.configure(CHANNEL, "-1007777777777")
        entered = asyncio.Event()
        original = two.video_starter.lock_offer

        async def observed_lock():
            entered.set()
            await original()

        two.video_starter.lock_offer = observed_lock
        task = asyncio.create_task(toggle(ctx(two)))
        await asyncio.wait_for(entered.wait(), 3)
        await one.commit()
        with pytest.raises(Notice, match="не менее 5"):
            await asyncio.wait_for(task, 5)
        assert not await two.settings.get_bool(ENABLED)
        assert await two.video_starter.sequence() == []


@pytest.mark.parametrize("action", ["order", "import"])
async def test_channel_changed_during_bot_lookup_cannot_restore_old_order(filedb, action):
    await setup(filedb)
    entered, resume = asyncio.Event(), asyncio.Event()

    async def get_chat(reference):
        entered.set()
        await resume.wait()
        return Chat(id=CHANNEL_ID, type="channel", title="Old source")

    async with filedb() as first:
        one = Uow(first)
        context = ctx(one, SimpleNamespace(get_chat=get_chat))
        url = "https://t.me/old_source/3"
        message = Message(
            message_id=1, date=datetime.now(UTC), chat=Chat(id=1, type="private"), text=url
        )
        operation = (
            save_order(context, url) if action == "order" else import_videos(context, message)
        )
        task = asyncio.create_task(operation)
        await asyncio.wait_for(entered.wait(), 3)
        # A real write can complete while Telegram is pending: no writer lock spans the API call.
        async with filedb() as second:
            two = Uow(second)
            assert await asyncio.wait_for(
                two.video_channels.configure(CHANNEL, "-1007777777777"), 3
            )
            await two.commit()
        resume.set()
        with pytest.raises(Notice, match="Канал изменился"):
            await asyncio.wait_for(task, 5)
        assert await one.video_starter.sequence() == []
        assert not await one.settings.get_bool(ENABLED)
        assert await one.settings.get(CHANNEL) == "-1007777777777"


async def test_order_rechecks_cached_disabled_setting_after_concurrent_activation(filedb):
    await setup(filedb)
    async with filedb() as first, filedb() as second:
        one, two = Uow(first), Uow(second)
        await one.settings.set(ENABLED, "0")
        await one.commit()
        cached = await second.get(Setting, ENABLED)
        assert cached.value == "0"
        await toggle(ctx(one))
        entered = asyncio.Event()
        original = two.video_starter.lock_offer

        async def observed_lock():
            entered.set()
            await original()

        two.video_starter.lock_offer = observed_lock
        task = asyncio.create_task(save_order(ctx(two), "3,1"))
        await asyncio.wait_for(entered.wait(), 3)
        await one.commit()
        with pytest.raises(Notice, match="не менее 5"):
            await asyncio.wait_for(task, 5)
        assert await two.settings.get_bool(ENABLED)
        assert len(await two.video_starter.sequence()) == 6
