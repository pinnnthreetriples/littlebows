"""Three channels, three roles: they must stay distinct, and the premium one never resets or
retires anything of the other two."""

import asyncio
from types import SimpleNamespace

import pytest
from aiogram.types import Chat

from shop_bot.handlers.admin.video_channels import set_channel
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_channels import PremiumVideosInChannel, PromotionRequired
from shop_bot.repos.video_starter import CHANNEL, ENABLED
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL
from shop_bot.services.errors import Notice
from tests.unit.premium_fakes import MAIN, PREMIUM, START, post, roles, three_channels

OTHER = "-1007777777777"


class NamedBot:
    """Resolves @oldchannel to MAIN and any numeric reference to a channel of that ID."""

    async def get_chat(self, reference):
        source = MAIN if reference == "@oldchannel" else str(reference)
        username = "oldchannel" if source == MAIN else None
        return Chat(id=int(source), type="channel", title="Source", username=username)


async def test_premium_channel_must_differ_from_the_other_two(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(CHANNEL, START)
        await uow.commit()
        configure = uow.video_channels.configure
        assert not await configure(PREMIUM_CHANNEL, MAIN)
        assert not await configure(PREMIUM_CHANNEL, START)
        assert not await configure(PREMIUM_CHANNEL, MAIN.removeprefix("-100"))
        assert await configure(PREMIUM_CHANNEL, PREMIUM)
        assert not await configure(CHANNEL_KEY, PREMIUM)
        assert not await configure(CHANNEL, PREMIUM.removeprefix("-100"))
        await uow.commit()
        assert await uow.settings.get(PREMIUM_CHANNEL) == PREMIUM


async def test_an_unresolved_username_of_another_role_blocks_the_save(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@oldchannel")
        await uow.commit()
        assert not await uow.video_channels.configure(PREMIUM_CHANNEL, PREMIUM)
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, "")


async def test_a_saved_username_is_resolved_to_its_number_when_the_premium_channel_is_saved(
    sessionmaker,
):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, "@oldchannel")
        await uow.videos.add_links(["https://t.me/oldchannel/4"])
        await uow.commit()
        await set_channel(SimpleNamespace(uow=uow, bot=NamedBot()), PREMIUM, PREMIUM_CHANNEL)
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY) == MAIN
        assert await uow.settings.get(PREMIUM_CHANNEL) == PREMIUM
        assert await uow.videos.count() == 1
    with pytest.raises(Notice, match="отличный от основного"):
        async with sessionmaker() as session:
            uow = Uow(session)
            await set_channel(SimpleNamespace(uow=uow, bot=NamedBot()), MAIN, PREMIUM_CHANNEL)


async def test_premium_channel_changed_during_resolution_is_a_stale_guard_refusal(filedb):
    async with filedb() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL, "@oldchannel")
        await uow.commit()

        class ChangingBot(NamedBot):
            async def get_chat(self, reference):
                if reference == "@oldchannel":
                    async with filedb() as concurrent:
                        fresh = Uow(concurrent)
                        assert await fresh.video_channels.configure(CHANNEL, OTHER)
                        await fresh.commit()
                return await super().get_chat(reference)

        with pytest.raises(Notice, match="настройки изменились"):
            await set_channel(SimpleNamespace(uow=uow, bot=ChangingBot()), PREMIUM, PREMIUM_CHANNEL)
        await uow.commit()
        assert await uow.settings.get(CHANNEL, fresh=True) == OTHER
        assert await uow.settings.get(PREMIUM_CHANNEL, fresh=True) == ""


async def test_changing_or_disconnecting_premium_keeps_offer_and_videos(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, OTHER)
        await uow.commit()
        assert await uow.settings.get_bool(ENABLED)
        assert len(await uow.video_starter.sequence()) == 1
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, "")
        await uow.commit()
        assert await uow.settings.get_bool(ENABLED)
        assert len(await uow.video_starter.sequence()) == 1
        assert await uow.videos.premium_count() == 1
        assert await uow.videos.count() == 1
        holding = await uow.video_channels.premium_holding()
        assert holding.in_channel == [] and holding.former == 1


async def test_a_channel_with_premium_videos_cannot_become_main_or_starter(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, "")
        await uow.commit()
        for key in (CHANNEL_KEY, CHANNEL):
            with pytest.raises(PremiumVideosInChannel):
                await uow.video_channels.configure(key, PREMIUM)
        ctx = SimpleNamespace(uow=uow, bot=NamedBot())
        with pytest.raises(Notice, match="премиум-видео"):
            await set_channel(ctx, PREMIUM, CHANNEL_KEY)
        await uow.commit()
        assert await uow.settings.get(CHANNEL_KEY) == MAIN
        assert await uow.videos.premium_count() == 1


async def test_connecting_a_channel_with_ordinary_videos_asks_first(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        for number in (1, 2):
            await uow.videos.capture(post(OTHER, number))
        await uow.commit()
        assert await uow.videos.count() == 2
        with pytest.raises(PromotionRequired) as asked:
            await uow.video_channels.configure(PREMIUM_CHANNEL, OTHER)
        assert (asked.value.promotable, asked.value.blocked, asked.value.channel) == (2, 0, OTHER)
        await uow.commit()
        assert await uow.settings.get(PREMIUM_CHANNEL) == ""
        assert await uow.videos.count() == 2
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, OTHER, confirm=True)
        await uow.commit()
        assert await uow.videos.count() == 0
        assert await uow.videos.premium_count() == 2
    assert {role for role, _ in (await roles(sessionmaker)).values()} == {"premium"}


async def test_confirmation_counts_videos_a_beginners_plan_holds_back(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.capture(post(OTHER, 1, f"unique-{START}-1"))
        await uow.videos.capture(post(OTHER, 2))
        await uow.commit()
        with pytest.raises(PromotionRequired) as asked:
            await uow.video_channels.configure(PREMIUM_CHANNEL, OTHER)
        assert (asked.value.promotable, asked.value.blocked) == (1, 1)
        assert await uow.video_channels.configure(PREMIUM_CHANNEL, OTHER, confirm=True) is True
        await uow.commit()
        assert [v.channel_role for v in await uow.video_starter.sequence()] == ["starter"]
        holding = await uow.video_channels.premium_holding()
        assert (len(holding.in_channel), holding.former, holding.held_back) == (1, 1, 1)


async def test_zero_for_the_premium_channel_does_not_reset_the_beginners_offer(sessionmaker):
    await three_channels(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        ctx = SimpleNamespace(uow=uow, bot=NamedBot())
        await set_channel(ctx, "0", PREMIUM_CHANNEL)
        await uow.commit()
        assert await uow.settings.get_bool(ENABLED)
        assert len(await uow.video_starter.sequence()) == 1


async def test_route_picks_the_role_premium_first_and_ignores_unknown_channels(sessionmaker):
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(CHANNEL_KEY, MAIN)
        await uow.settings.set(CHANNEL, "@startname")
        await uow.settings.set(PREMIUM_CHANNEL, PREMIUM.removeprefix("-100"))
        await uow.commit()
        route = uow.video_channels.route
        assert await route(int(MAIN), None) == "regular"
        assert await route(int(START), "StartName") == "starter"
        assert await route(int(PREMIUM), None) == "premium"
        assert await route(-1002222222222, None) is None
        assert await route(-1002222222222, "somebody") is None
        await uow.settings.set(PREMIUM_CHANNEL, "@startname")
        await uow.commit()
        assert await route(int(START), "startname") == "premium"


async def test_concurrent_premium_and_starter_saves_cannot_share_a_channel(filedb):
    async def save(key):
        async with filedb() as session:
            uow = Uow(session)
            saved = await uow.video_channels.configure(key, OTHER)
            await uow.commit()
            return saved

    results = await asyncio.wait_for(
        asyncio.gather(save(PREMIUM_CHANNEL), save(CHANNEL), save(CHANNEL_KEY)), 10
    )
    assert results.count(True) == 1
    async with filedb() as session:
        uow = Uow(session)
        holders = [
            key
            for key in (PREMIUM_CHANNEL, CHANNEL, CHANNEL_KEY)
            if await uow.settings.get(key, fresh=True) == OTHER
        ]
        assert len(holders) == 1
