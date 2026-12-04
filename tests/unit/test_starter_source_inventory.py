from types import SimpleNamespace

from aiogram.types import Chat
from sqlalchemy import select

from shop_bot.db.models.videos import VideoAlias, VideoLink
from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.handlers.admin.video_starter import append_video, change_count, toggle
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_aliases import targets
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY

SOURCE = "-1001234567890"
PUBLIC = "https://t.me/oldchannel/17"
NUMERIC = "https://t.me/c/1234567890/17"


class ChannelBot:
    async def get_chat(self, reference):
        return Chat(id=int(SOURCE), type="channel", username="oldchannel", title="Source")


async def test_distinct_public_asset_with_only_source_provenance_is_editable(filedb):
    async with filedb() as session:
        uow = Uow(session)
        public = VideoLink(
            url=PUBLIC, file_id="public-file", file_unique_id="public-unique", media_kind="video"
        )
        numeric = VideoLink(
            url=NUMERIC, file_id="numeric-file", file_unique_id="numeric-unique", media_kind="video"
        )
        unrelated = VideoLink(
            url="https://t.me/unrelated/17", channel_role="starter", file_unique_id="unrelated"
        )
        for link in (public, numeric, unrelated):
            uow.add(link)
        # The administrator explicitly distinguishes this source from the ordinary archive.
        await uow.settings.set(CHANNEL_KEY, "-1009999999999")
        await uow.commit()
        context = SimpleNamespace(uow=uow, bot=ChannelBot())
        await set_channel(context, "@oldchannel", CHANNEL)
        await uow.commit()
        # Conflicting Telegram identities retain their own addresses: public has no numeric alias.
        aliases = list(
            await session.scalars(select(VideoAlias).where(VideoAlias.link_id == public.id))
        )
        assert [(row.url, row.channel_id) for row in aliases] == [(PUBLIC, SOURCE)]
        resolved = await targets(session, [PUBLIC, NUMERIC])
        assert resolved[PUBLIC].id == public.id and resolved[NUMERIC].id == numeric.id
        inventory = await uow.video_starter.inventory()
        assert {link.id for link in inventory} == {public.id, numeric.id}
        assert await uow.video_starter.post_numbers(inventory) == {public.id: 17, numeric.id: 17}
        # Inventory buttons can build a verified two-file offer from both distinct assets.
        await append_video(context, public.id)
        await append_video(context, numeric.id)
        await change_count(context, 2)
        await toggle(context)
        await uow.commit()
        assert [link.id for link in await uow.video_starter.sequence()] == [public.id, numeric.id]
        assert unrelated.id not in {link.id for link in await uow.video_starter.inventory()}
