import asyncio

import pytest

from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from tests.unit.starter_channel_fakes import MAIN, MAIN_URLS, START, channels
from tests.unit.starter_fakes import BUYER, STARTER, buy
from tests.unit.starter_game_fakes import award, game
from tests.video_stock import delivered

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")


async def test_swapping_preserves_the_plan_and_repeats_main_only_after_all_fresh_videos(
    sessionmaker,
):
    await channels(sessionmaker)
    assert await buy(sessionmaker, count=2) == STARTER[:2]
    await delivered(sessionmaker, BUYER)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.swap((MAIN, START), (MAIN, START))
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY) == START
        assert await uow.settings.get(CHANNEL) == MAIN
        assert not await uow.settings.get_bool(ENABLED)
        assert await uow.video_starter.sequence() == []
        assert await uow.videos.count() == 6
        assert await uow.videos.count(BUYER) == 3
    game_id, _, _ = await game(sessionmaker, count=3)
    assert (await award(sessionmaker, game_id, "after-swap"))[1] == STARTER[2:5]
    assert await buy(sessionmaker) == STARTER[5:6]
    await delivered(sessionmaker, BUYER)
    assert set(await buy(sessionmaker, count=6)) == set(STARTER)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(MAIN_URLS[:5]))
        await uow.settings.set(COUNT, "5")
        await uow.settings.set(ENABLED, "1")
        await uow.commit()
    assert await buy(sessionmaker, user_id=3003, count=5) == MAIN_URLS[:5]
    assert set(await buy(sessionmaker)) <= set(STARTER)


async def test_replacing_main_can_promote_a_previously_retired_starter_channel(sessionmaker):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert not await uow.video_channels.configure(CHANNEL_KEY, START)
        assert await uow.video_channels.configure(CHANNEL, "-1007777777777")
        assert await uow.video_channels.configure(CHANNEL_KEY, START)
        await uow.commit()
        assert len(await uow.videos.pick(9009, 100)) == 14
        # Re-importing a promoted source must keep its normal role.
        await uow.videos.capture(ChannelVideo(int(START), 3, None, "refreshed", "unique3", "video"))
        await uow.commit()
        assert await uow.videos.count() == 14


async def test_same_media_in_both_channels_has_one_identity_and_starter_role_precedence(
    sessionmaker,
):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert not await uow.videos.capture(
            ChannelVideo(int(MAIN), 99, None, "updated-file", "unique3", "video")
        )
        await uow.commit()
        links = await uow.video_starter.resolve([STARTER[0], "https://t.me/c/1111111111/99"])
        assert links[0].id == links[1].id and links[0].starter_only
        assert await uow.videos.count() == 8
        assert set(v.url for v in await uow.videos.pick(BUYER, 8)) == set(MAIN_URLS)
    assert await buy(sessionmaker, count=5) == STARTER[:5]


async def test_concurrent_source_replacements_cannot_leave_equal_channels(filedb):
    await channels(filedb)

    async def replace(key):
        async with filedb() as session:
            uow = Uow(session)
            changed = await uow.video_channels.configure(key, "-1009999999999")
            await uow.commit()
            return changed

    results = await asyncio.wait_for(asyncio.gather(replace(CHANNEL_KEY), replace(CHANNEL)), 10)
    assert sorted(results) == [False, True]
    async with filedb() as session:
        uow = Uow(session)
        assert await uow.settings.get(CHANNEL_KEY) != await uow.settings.get(CHANNEL)


async def test_stale_swap_cannot_overwrite_a_more_recent_channel_setting(sessionmaker):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure(CHANNEL_KEY, "-1009999999999")
        await uow.commit()
        assert not await uow.video_channels.swap((MAIN, START), (MAIN, START))
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY) == "-1009999999999"
        assert await uow.settings.get(CHANNEL) == START


async def test_shared_asset_uses_the_starter_post_number_in_the_admin_editor(sessionmaker):
    await channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(
            ChannelVideo(int(START), 99, None, "main-updated", "main-unique1", "video")
        )
        link = (await uow.video_starter.resolve([MAIN_URLS[0]]))[0]
        assert link.url == MAIN_URLS[0] and link.starter_only
        assert await uow.video_starter.post_numbers([link]) == {link.id: 99}
        assert await uow.videos.count() == 7


async def test_capture_rechecks_replaced_channels_instead_of_using_a_cached_setting(sessionmaker):
    from aiogram import Bot

    from shop_bot.handlers.channel import on_channel_post
    from tests.handlers.harness import TEST_TOKEN, RecordingSession
    from tests.unit.stars_fakes import CONFIG
    from tests.unit.test_channel_capture import _make_msg

    await channels(sessionmaker)
    async with sessionmaker() as first:
        old = Uow(first)
        assert await old.settings.get(CHANNEL_KEY) == MAIN
        async with sessionmaker() as second:
            fresh = Uow(second)
            assert await fresh.video_channels.configure(CHANNEL_KEY, "-1007777777777")
            await fresh.commit()
        await on_channel_post(
            _make_msg(int(MAIN), 100), old, Bot(TEST_TOKEN, session=RecordingSession()), CONFIG
        )
        assert await old.video_starter.resolve(["https://t.me/c/1111111111/100"]) == []


async def test_boundary_gift_can_repeat_promoted_starter_assets_only_after_the_prefix_and_fresh_stock(
    sessionmaker,
):
    await channels(sessionmaker)
    assert await buy(sessionmaker, count=2) == STARTER[:2]
    await delivered(sessionmaker, BUYER)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.swap((MAIN, START), (MAIN, START))
        await uow.commit()
    game_id, _, _ = await game(sessionmaker, count=6)
    _, links = await award(sessionmaker, game_id, "boundary")
    assert links[:4] == STARTER[2:6] and set(links[4:]) == set(STARTER[:2])
    assert len(set(links)) == 6
