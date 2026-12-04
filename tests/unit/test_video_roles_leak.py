"""A premium video must never reach an ordinary pool: one video per role, every read checked."""

import pytest

from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan
from shop_bot.repos.uow import Uow
from shop_bot.services.discord_archive import DiscordVideo, jump_url
from shop_bot.services.errors import Notice
from shop_bot.services.video_starter import capacity, pick
from tests.unit.premium_fakes import BUYER, MAIN, PREMIUM, START, post, roles, three_channels, url
from tests.unit.starter_game_fakes import award, game

DISCORD = jump_url(1, 2, 3)


async def with_discord(maker) -> None:
    await three_channels(maker)
    async with maker() as session:
        uow = Uow(session)
        await uow.videos.capture_discord(DiscordVideo(1, 2, 3, "clip.mp4", 10))
        await uow.commit()


async def test_mirror_and_roles_follow_the_channels(sessionmaker):
    await with_discord(sessionmaker)
    assert await roles(sessionmaker) == {
        url(MAIN, 1): ("regular", False),
        url(START, 1): ("starter", True),
        url(PREMIUM, 1): ("premium", True),
        DISCORD: ("regular", False),
    }


async def test_ordinary_reads_return_only_regular_videos(sessionmaker):
    await with_discord(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 1
        assert await uow.videos.count(platform="dc") == 1
        assert await uow.videos.count(BUYER) == 1
        fresh = await uow.videos.pick(BUYER, 99)
        assert [v.url for v in fresh] == [url(MAIN, 1)]
        await uow.videos.issue(BUYER, None, fresh)
        repeat = await uow.videos.pick(BUYER, 99)  # the branch that serves the oldest repeats
        assert [v.url for v in repeat] == [url(MAIN, 1)]
        assert [v.url for v in await uow.videos.pick(BUYER, 99, "dc")] == [DISCORD]
        assert await uow.videos.premium_count() == 1


async def test_starter_reads_return_only_starter_videos(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert [v.url for v in await uow.video_starter.inventory()] == [url(START, 1)]
        assert [v.url for v in await uow.video_starter.sequence()] == [url(START, 1)]
        links, position = await uow.video_starter.candidate(BUYER)
        assert [v.url for v in links] == [url(START, 1)] and position == 0


async def test_capacity_and_gifts_never_count_or_hand_out_premium(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await capacity(uow) == 2
        assert await capacity(uow, BUYER) == 2
        picked = await pick(uow, BUYER, 2)
        assert [v.url for v in picked] == [url(START, 1), url(MAIN, 1)]
        with pytest.raises(Notice):
            await pick(uow, BUYER + 1, 3)


async def test_game_prizes_never_include_premium(sessionmaker):
    await three_channels(sessionmaker)
    impossible, _, _ = await game(sessionmaker, count=3)
    with pytest.raises(Notice):  # three videos exist only if the premium one were counted
        await award(sessionmaker, impossible, "three")
    possible, _, _ = await game(sessionmaker, count=2, kind="wheel")
    assert (await award(sessionmaker, possible, "two"))[1] == [url(START, 1), url(MAIN, 1)]


async def test_archive_cleanup_touches_only_the_ordinary_archive(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.archive_split(MAIN) == (1, 0)
        assert await uow.video_channels.archive_split(PREMIUM) == (0, 1)
        assert await uow.video_channels.retire_others("") == 1
        await uow.commit()
    assert set(await roles(sessionmaker)) == {url(START, 1), url(PREMIUM, 1)}


async def test_started_plan_never_serves_a_video_that_became_premium(sessionmaker):
    await three_channels(sessionmaker, starter_count=2)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.capture(post(START, 2))
        await uow.video_starter.set_sequence(
            await uow.video_starter.resolve([url(START, 1), url(START, 2)])
        )
        await uow.commit()
        assert [v.url for v in await pick(uow, BUYER, 1)] == [url(START, 1)]
        await uow.commit()
        item = await session.get(VideoStarterItem, (BUYER, 1))
        plan = await session.get(VideoStarterPlan, BUYER)
        assert item is not None and plan is not None and plan.next_position == 1
        victim = await uow.videos.get(item.link_id)
        assert victim is not None
        victim.channel_role = "premium"
        await uow.commit()
        links, position = await uow.video_starter.candidate(BUYER)
        assert links == [] and position == -1
        with pytest.raises(Notice):
            await pick(uow, BUYER, 1)
