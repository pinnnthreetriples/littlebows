"""`/videocard`: the admin's switch of the card, and nobody else's."""

from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.widgets.api import SendWidget
from shop_bot.services.widgets.entry import in_rollout
from tests.handlers.harness import USER_ID, Chatter, RecordingSession


async def setting(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def test_an_admin_switches_the_card_on_for_a_pilot_and_off_again(
    admin: Chatter, client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/videocard")
    assert "выключена" in admin.text() and "никому" in admin.text()
    await admin.say("/videocard pilot 1001, 7")
    await admin.say("/videocard on")
    assert "включена" in admin.text() and "7, 1001" in admin.text()
    await client.say("/start")
    await client.tap("🎬 Купить видео")
    assert isinstance(bot.session, RecordingSession)
    assert len([c for c in bot.session.calls if isinstance(c, SendWidget)]) == 1
    await admin.say("/videocard off")
    assert "выключена" in admin.text()
    assert await setting(sessionmaker, "video_widgets_pilot_ids") == "1001,7"


async def test_the_share_of_users_and_the_empty_pilot_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/videocard percent 100")
    assert "100%" in admin.text() and in_rollout(USER_ID, 100)
    await admin.say("/videocard pilot -")
    assert await setting(sessionmaker, "video_widgets_pilot_ids") == ""


async def test_wrong_arguments_show_the_usage_and_change_nothing(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    for wrong in ("on now", "percent 101", "percent x", "pilot abc", "start"):
        await admin.say(f"/videocard {wrong}")
        assert "/videocard on | off" in admin.text(), wrong
    assert await setting(sessionmaker, "video_widgets_enabled") == "0"


async def test_a_client_cannot_switch_it(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    await client.say("/start")
    await client.say("/videocard on")
    assert await setting(sessionmaker, "video_widgets_enabled") == "0"
