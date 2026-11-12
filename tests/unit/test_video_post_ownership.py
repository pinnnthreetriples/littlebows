from types import SimpleNamespace

import pytest
from sqlalchemy import select

from shop_bot.db.models.videos import VideoAlias, VideoIssue
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import targets
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, ChannelVideo
from tests.unit.test_legacy_video_channel_binding import OLD, OTHER, PRIVATE, PUBLIC, ChannelBot


@pytest.mark.parametrize("bind_before_capture", [False, True])
@pytest.mark.parametrize("public_number", [1, 42])
async def test_migrated_shared_asset_does_not_own_another_channels_post(
    sessionmaker, bind_before_capture, public_number
):
    async with sessionmaker() as session:
        uow, bot = Uow(session), ChannelBot()
        ctx = SimpleNamespace(uow=uow, bot=bot)
        await set_channel(ctx, "@oldchannel", CHANNEL)
        await uow.videos.capture(ChannelVideo(int(OLD), 1, "oldchannel", "old", "shared", "video"))
        await uow.videos.capture(
            ChannelVideo(int(OTHER), 7, "otherchannel", "copy", "shared", "video")
        )
        original = (await targets(session, [PRIVATE]))[PRIVATE]
        await uow.users.touch(9001, None, "Buyer", None)
        await uow.videos.issue(9001, None, [original])
        public = f"https://t.me/oldchannel/{public_number}"
        if public_number != 1:
            uow.add(VideoAlias(url=public, link_id=original.id))
        await uow.flush()
        # s4 adds nullable provenance; old merged assets retain their old exact aliases.
        for alias in await session.scalars(select(VideoAlias)):
            alias.channel_id = None
        await uow.commit()
        bot.owner = OTHER
        if bind_before_capture:
            await set_channel(ctx, "@oldchannel", CHANNEL_KEY)
            await uow.commit()
        current = f"https://t.me/c/2222222222/{public_number}"
        assert await targets(session, [current]) == {}
        assert await uow.videos.capture(
            ChannelVideo(int(OTHER), public_number, "oldchannel", "new", "different", "video")
        )
        await uow.commit()
        resolved = await targets(session, [PUBLIC, PRIVATE, public, current])
        assert resolved[PUBLIC].id == resolved[PRIVATE].id == resolved[public].id == original.id
        assert resolved[current].id != original.id
        assert resolved[current].file_unique_id == "different"
        assert (await session.get(VideoAlias, public)).channel_id is None
        assert set(await session.scalars(select(VideoIssue.link_id))) == {original.id}
