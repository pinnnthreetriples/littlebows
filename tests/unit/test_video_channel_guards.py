import asyncio
from types import SimpleNamespace

import pytest
from aiogram.types import Chat
from sqlalchemy import func, select

from shop_bot.db.models.videos import VideoAlias, VideoLink
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_channels import ArchiveSourceRequired
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from shop_bot.services.errors import Notice

ARCHIVE, OTHER = "-1001234567890", "-1002222222222"
URLS = [f"https://t.me/c/1234567890/{n}" for n in range(1, 4)]


class ChannelBot:
    async def get_chat(self, reference):
        source = ARCHIVE if reference == "@archive" else str(reference)
        return Chat(
            id=int(source),
            type="channel",
            title="Source",
            username="archive" if source == ARCHIVE else None,
        )


async def write_after_refusal(maker):
    async with maker() as session:
        fresh = Uow(session)
        assert await fresh.settings.get("uncommitted_channel_edit") == ""
        await fresh.settings.set("writer_after_refusal", "available")
        await fresh.commit()


@pytest.mark.parametrize("same_channel", [False, True])
async def test_channel_refusal_releases_writer_before_notice_is_sent(filedb, same_channel):
    async with filedb() as session:
        uow = Uow(session)
        await uow.videos.add_links(URLS)
        if same_channel:
            await uow.settings.set(CHANNEL_KEY, ARCHIVE)
        await uow.commit()
        await uow.settings.set("uncommitted_channel_edit", "must roll back")
        ctx = SimpleNamespace(uow=uow, bot=ChannelBot())
        reason = "отличный от основного" if same_channel else "Сначала сохраните основной канал"
        with pytest.raises(Notice, match=reason):
            await set_channel(ctx, ARCHIVE, CHANNEL)
        # The original session stays open, without a caller commit or rollback before the reply.
        await asyncio.wait_for(write_after_refusal(filedb), timeout=1)
        assert await uow.videos.count() == 3


async def test_unconfigured_archive_cannot_become_starter_only(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links(URLS)
        await uow.commit()
        with pytest.raises(ArchiveSourceRequired):
            await uow.video_channels.configure(CHANNEL, ARCHIVE)
        await uow.commit()
        assert await uow.settings.get(CHANNEL) == ""
        assert await uow.videos.count() == 3
        assert await uow.video_channels.configure(CHANNEL, OTHER)
        await uow.commit()
        assert await uow.videos.count() == 3


@pytest.mark.parametrize("numeric_is_starter", [False, True])
async def test_rejected_public_source_rolls_back_bindings_and_merges(
    sessionmaker, numeric_is_starter
):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links([URLS[0], "https://t.me/archive/1"])
        numeric = (await uow.video_starter.resolve([URLS[0]]))[0]
        numeric.channel_role = "starter" if numeric_is_starter else "regular"
        await uow.commit()
        aliases = int(await session.scalar(select(func.count()).select_from(VideoAlias)))
        with pytest.raises(ArchiveSourceRequired):
            await uow.video_channels.configure(CHANNEL, ARCHIVE, usernames={"archive"})
        await uow.commit()
        assert await uow.videos.count() == 2 - numeric_is_starter
        assert await uow.settings.get(CHANNEL) == ""
        assert await session.scalar(select(func.count()).select_from(VideoAlias)) == aliases
        assert {v.url for v in await session.scalars(select(VideoLink))} == {
            URLS[0],
            "https://t.me/archive/1",
        }


async def test_shared_ordinary_file_cannot_be_removed_by_binding_a_starter_alias(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(ChannelVideo(int(OTHER), 1, None, "file", "shared", "video"))
        await uow.videos.capture(
            ChannelVideo(int(ARCHIVE), 1, "archive", "same-file", "shared", "video")
        )
        await uow.commit()
        with pytest.raises(ArchiveSourceRequired):
            await uow.video_channels.configure(CHANNEL, ARCHIVE, usernames={"archive"})
        await uow.commit()
        assert await uow.videos.count() == 1


@pytest.mark.parametrize("key", [CHANNEL, CHANNEL_KEY])
async def test_legacy_opposite_source_is_resolved_before_comparison(sessionmaker, key):
    async with sessionmaker() as session:
        uow = Uow(session)
        other = CHANNEL_KEY if key == CHANNEL else CHANNEL
        await uow.settings.set(other, "@archive")
        await uow.videos.add_links(URLS)
        await uow.commit()
        ctx = SimpleNamespace(uow=uow, bot=ChannelBot())
        with pytest.raises(Notice, match="отличный от основного"):
            await set_channel(ctx, ARCHIVE, key)
        await uow.commit()
        assert await uow.settings.get(other) == "@archive"
        assert await uow.settings.get(key) == ""
        assert await uow.videos.count() == 3


async def test_distinct_legacy_main_is_normalized_and_keeps_its_archive(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@archive")
        await uow.videos.add_links([URLS[0], "https://t.me/archive/2"])
        await uow.commit()
        await set_channel(SimpleNamespace(uow=uow, bot=ChannelBot()), OTHER, CHANNEL)
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY) == ARCHIVE
        assert await uow.settings.get(CHANNEL) == OTHER
        assert await uow.videos.count() == 2


async def test_unresolved_legacy_source_is_rejected_by_repository(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@archive")
        await uow.videos.add_links(URLS)
        await uow.commit()
        assert not await uow.video_channels.configure(CHANNEL, ARCHIVE, usernames={"archive"})
        await uow.commit()
        assert await uow.videos.count() == 3


async def test_source_changed_during_resolution_is_not_overwritten(filedb):
    async with filedb() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@archive")
        await uow.videos.add_links(URLS)
        await uow.commit()

        class ChangingBot(ChannelBot):
            async def get_chat(self, reference):
                if reference == "@archive":
                    async with filedb() as concurrent:
                        fresh = Uow(concurrent)
                        assert await fresh.video_channels.configure(CHANNEL_KEY, OTHER)
                        await fresh.commit()
                return await super().get_chat(reference)

        with pytest.raises(Notice, match="настройки изменились"):
            await set_channel(SimpleNamespace(uow=uow, bot=ChangingBot()), OTHER, CHANNEL)
        await asyncio.wait_for(write_after_refusal(filedb), timeout=1)
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY, fresh=True) == OTHER
        assert await uow.settings.get(CHANNEL) == ""
        assert await uow.videos.count() == 3
