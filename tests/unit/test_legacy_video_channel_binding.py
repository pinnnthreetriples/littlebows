from types import SimpleNamespace

import pytest
from aiogram.types import Chat
from sqlalchemy import select

from shop_bot.db.migrate import upgrade
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan, VideoStarterSlot
from shop_bot.db.models.videos import VideoAlias, VideoIssue, VideoLink
from shop_bot.db.session import make_engine, make_sessionmaker
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.handlers.admin.video_sources import fingerprint, sources_section
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import targets
from shop_bot.repos.video_starter import CHANNEL, COUNT, ENABLED
from shop_bot.services import video_media
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from shop_bot.services.errors import Notice
from shop_bot.services.user_admin import give_videos
from shop_bot.services.video_starter import available
from tests.handlers.harness import RecordingSession
from tests.unit.starter_fakes import buy
from tests.unit.test_video_alias_migration import PRIVATE, PUBLIC, _legacy
from tests.unit.video_delivery_fakes import bot_with
from tests.video_stock import delivered, ready, stock

pytestmark = pytest.mark.usefixtures("fixed_starter_draw")

OLD, OTHER = "-1001234567890", "-1002222222222"
PREFIX = [f"https://t.me/c/1234567890/{n}" for n in range(2, 7)]


class ChannelBot:
    id = 1

    def __init__(self):
        self.owner = OLD

    async def get_chat_member(self, chat_id, user_id):
        return None

    async def get_chat(self, reference):
        channel = self.owner if reference == "@oldchannel" else str(reference)
        username = "oldchannel" if channel == self.owner else None
        return Chat(id=int(channel), type="channel", username=username, title="Channel")


@pytest.fixture
async def legacy_maker(tmp_path):
    url = await _legacy(tmp_path / "legacy.db")
    await upgrade(url)
    engine = make_engine(url)
    maker = make_sessionmaker(engine)
    async with maker() as session:
        # Reclassifying an existing archive requires an explicitly configured main source.
        await Uow(session).settings.set(CHANNEL_KEY, "-1009999999999")
        await session.commit()
    yield maker
    await engine.dispose()


@pytest.mark.parametrize("swap", [False, True])
async def test_verified_legacy_source_cannot_supply_a_sixth_starter_video(legacy_maker, swap):
    async with legacy_maker() as session:
        uow = Uow(session)
        ctx = SimpleNamespace(uow=uow, bot=ChannelBot())
        if swap:
            await set_channel(ctx, "@oldchannel", CHANNEL_KEY)
            await set_channel(ctx, OTHER, CHANNEL)
            assert await uow.video_channels.swap((OLD, OTHER), (OLD, OTHER))
        else:
            await set_channel(ctx, OTHER, CHANNEL)
            await set_channel(ctx, "@oldchannel", CHANNEL)
        for number in range(2, 7):
            await uow.videos.capture(
                ChannelVideo(int(OLD), number, "oldchannel", f"file{number}", f"u{number}", "video")
            )
        await uow.video_starter.set_sequence(await uow.video_starter.resolve(PREFIX))
        await ready(uow)
        await uow.settings.set(COUNT, "5")
        await uow.settings.set(ENABLED, "1")
        await uow.users.touch(6789, None, "Buyer", None)
        await uow.commit()
        assert await uow.videos.count() == 0
        assert len(await uow.video_starter.inventory()) == 6
        with pytest.raises(Notice, match="Выбери меньшее количество"):
            await available(uow, 6789, 6)
    assert await buy(legacy_maker, user_id=6789, count=2) == PREFIX[:2]
    async with legacy_maker() as session:
        uow = Uow(session)
        assert (await give_videos(uow, 6789, 3)).content.splitlines() == PREFIX[2:]
        await uow.commit()
        with pytest.raises(Notice, match="нет в наличии"):
            await available(uow, 6789, 1)
        assert await uow.video_channels.configure(CHANNEL, "-1003333333333")
        assert await uow.video_channels.configure(CHANNEL_KEY, OLD)
        await uow.commit()
        assert await uow.videos.count() == 6
    assert await buy(legacy_maker, user_id=6789) == [PUBLIC]
    await delivered(legacy_maker, 6789)
    assert len(await buy(legacy_maker, user_id=6789)) == 1


async def test_verified_binding_merges_legacy_duplicates_and_keeps_history_and_plans(legacy_maker):
    async with legacy_maker() as session:
        uow = Uow(session)
        duplicate = VideoLink(
            url="http://t.me/OldChannel/1/", file_id="cached", file_unique_id="u1"
        )
        numeric = VideoLink(url=PRIVATE)
        uow.add(duplicate)
        uow.add(numeric)
        await uow.flush()
        await uow.videos.issue(1, None, [duplicate, numeric])
        plan = await session.get(VideoStarterPlan, 1)
        plan.target_count, plan.next_position = 1, 0
        uow.add(VideoStarterItem(user_id=1, position=0, link_id=duplicate.id))
        uow.add(VideoStarterSlot(position=0, link_id=duplicate.id))
        await uow.settings.set(CHANNEL, OLD)
        await uow.flush()
        queued = list(await session.scalars(select(VideoDelivery)))
        snapshots = [(row.url, row.file_id, row.status) for row in queued]
        await set_channel(SimpleNamespace(uow=uow, bot=ChannelBot()), "@oldchannel", CHANNEL)
        await uow.commit()
        links = await targets(session, [PUBLIC, PRIVATE, "http://t.me/OldChannel/1/"])
        assert {row.id for row in links.values()} == {1}
        assert links[PUBLIC].file_id == "cached" and links[PUBLIC].starter_only
        for model in (VideoIssue, VideoDelivery, VideoStarterItem, VideoStarterSlot):
            assert set(await session.scalars(select(model.link_id))) == {1}
        assert [(row.url, row.file_id, row.status) for row in queued] == snapshots
        assert await stock(uow, [PRIVATE, PUBLIC]) == 0
        assert await uow.videos.count() == 0


async def test_username_transfer_does_not_rebind_historical_posts(legacy_maker):
    async with legacy_maker() as session:
        uow = Uow(session)
        bot = ChannelBot()
        ctx = SimpleNamespace(uow=uow, bot=bot)
        await set_channel(ctx, "@oldchannel", CHANNEL)
        bot.owner = OTHER
        await set_channel(ctx, "@oldchannel", CHANNEL_KEY)
        await uow.commit()
        assert (await targets(session, [PRIVATE]))[PRIVATE].id == 1
        assert await targets(session, ["https://t.me/c/2222222222/1"]) == {}
        assert (await session.get(VideoLink, 1)).starter_only


async def test_conflicting_cached_assets_are_isolated_without_merging(legacy_maker):
    async with legacy_maker() as session:
        uow = Uow(session)
        original = await session.get(VideoLink, 1)
        original.file_id, original.file_unique_id = "original", "original-unique"
        duplicate = VideoLink(
            url="HTTP://T.ME/OldChannel/1/", file_id="replacement", file_unique_id="other-unique"
        )
        uow.add(duplicate)
        await uow.flush()
        await uow.videos.issue(1, None, [duplicate])
        await set_channel(SimpleNamespace(uow=uow, bot=ChannelBot()), "@oldchannel", CHANNEL)
        await uow.commit()
        assert original.active and duplicate.active
        assert original.file_id == "original" and duplicate.file_id == "replacement"
        assert original.starter_only and duplicate.starter_only
        assert set(await session.scalars(select(VideoIssue.link_id))) == {1, duplicate.id}
        assert await uow.videos.count() == 0


async def test_swap_resolves_both_sources_before_binding(legacy_maker, monkeypatch):
    async with legacy_maker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, OLD)
        await uow.settings.set(CHANNEL, OTHER)
        await uow.commit()
        events = []
        bot = ChannelBot()
        get_chat, bind = bot.get_chat, uow.video_channels.bind

        async def inspect(reference):
            events.append(("get_chat", str(reference)))
            return await get_chat(reference)

        async def remember(channel, usernames):
            events.append(("bind", channel))
            return await bind(channel, usernames)

        monkeypatch.setattr(bot, "get_chat", inspect)
        monkeypatch.setattr(uow.video_channels, "bind", remember)
        data = AdmCb(section="video_sources", action="apply", value=fingerprint((OLD, OTHER)))
        await sources_section(SimpleNamespace(uow=uow, bot=bot, user_id=1), data)
        await uow.commit()
        # The result screen then looks both channels up again for their names.
        assert events[:4] == [
            ("get_chat", OLD),
            ("get_chat", OTHER),
            ("bind", OLD),
            ("bind", OTHER),
        ]
        assert await uow.settings.get(CHANNEL) == OLD
        assert (await session.get(VideoLink, 1)).starter_only


async def test_conflicting_numeric_alias_keeps_its_identity_and_unpinned_delivery(legacy_maker):
    async with legacy_maker() as session:
        uow = Uow(session)
        original = await session.get(VideoLink, 1)
        original.file_id, original.file_unique_id = "original", "a"
        numeric = VideoLink(url=PRIVATE, file_id="numeric", file_unique_id="b")
        uow.add(numeric)
        await uow.flush()
        uow.add(VideoAlias(url=PRIVATE, link_id=numeric.id))
        await uow.flush()
        before = {url: link.id for url, link in (await targets(session, [PUBLIC, PRIVATE])).items()}
        await set_channel(SimpleNamespace(uow=uow, bot=ChannelBot()), "@oldchannel", CHANNEL)
        await uow.commit()
        after = {url: link.id for url, link in (await targets(session, [PUBLIC, PRIVATE])).items()}
        assert before == after == {PUBLIC: 1, PRIVATE: numeric.id}
        assert original.starter_only and numeric.starter_only
        assert original.active and numeric.active
        row = await session.scalar(select(VideoDelivery))
        row.url, row.link_id, row.file_id = PRIVATE, None, None
        async with bot_with(RecordingSession()) as bot:
            await video_media.send(bot, uow, row, 1)
        assert row.link_id == numeric.id and row.file_id == "numeric"


@pytest.mark.parametrize("migrated_capture", [False, True])
async def test_new_username_owner_is_captured_without_taking_old_posts(
    legacy_maker, migrated_capture
):
    async with legacy_maker() as session:
        uow = Uow(session)
        bot = ChannelBot()
        ctx = SimpleNamespace(uow=uow, bot=bot)
        await set_channel(ctx, "@oldchannel", CHANNEL)
        await uow.videos.capture(
            ChannelVideo(int(OLD), 1, "oldchannel", "old", "old-file", "video")
        )
        if migrated_capture:
            for alias in await session.scalars(select(VideoAlias)):
                alias.channel_id = None
        await uow.commit()
        bot.owner = OTHER
        await set_channel(ctx, "@oldchannel", CHANNEL_KEY)
        assert await uow.videos.capture(
            ChannelVideo(int(OTHER), 1, "oldchannel", "new", "new-file", "video")
        )
        await uow.commit()
        current = "https://t.me/c/2222222222/1"
        resolved = await targets(session, [PUBLIC, PRIVATE, current])
        assert resolved[PUBLIC].id == resolved[PRIVATE].id == 1
        assert resolved[current].id != 1 and resolved[current].file_id == "new"
        assert resolved[PRIVATE].file_id == "old" and resolved[PRIVATE].starter_only
        assert not resolved[current].starter_only
        assert set(await session.scalars(select(VideoIssue.link_id))) == {1}
        assert (await session.scalar(select(VideoDelivery))).link_id == 1


async def test_rejected_source_configuration_does_not_merge_legacy_rows(legacy_maker):
    async with legacy_maker() as session:
        uow = Uow(session)
        duplicate = VideoLink(url="http://t.me/OldChannel/1/")
        uow.add(duplicate)
        await uow.settings.set(CHANNEL_KEY, OLD)
        await uow.commit()
        with pytest.raises(Notice, match="отдельный канал"):
            await set_channel(SimpleNamespace(uow=uow, bot=ChannelBot()), "@oldchannel", CHANNEL)
        await uow.commit()
        await uow.refresh(duplicate)  # The rejected input rolls back and expires cached ORM rows.
        assert duplicate.active and duplicate.url == "http://t.me/OldChannel/1/"
        assert await targets(session, [PRIVATE]) == {}
