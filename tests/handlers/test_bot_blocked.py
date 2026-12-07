"""Telegram's word that a user blocked or unblocked the bot, and any update from a user the
shop thought gone, keep `users.blocked` true to life: parked videos depend on it."""

from datetime import datetime

from aiogram.types import Chat, ChatMemberBanned, ChatMemberMember, ChatMemberUpdated, Update
from aiogram.types import User as TgUser

from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID


async def blocked(maker) -> bool:
    async with maker() as session:
        return (await Uow(session).users.get(USER_ID)).blocked


async def member_update(client, status: str) -> None:
    who = TgUser(id=USER_ID, is_bot=False, first_name="Тест")
    bot = TgUser(id=1, is_bot=True, first_name="bot")
    states = {
        "kicked": ChatMemberBanned(user=bot, until_date=datetime.now()),
        "member": ChatMemberMember(user=bot),
    }
    old = "member" if status == "kicked" else "kicked"
    event = ChatMemberUpdated(
        chat=Chat(id=USER_ID, type="private"),
        from_user=who,
        date=datetime.now(),
        old_chat_member=states[old],
        new_chat_member=states[status],
    )
    await client.dp.feed_update(client.bot, Update(update_id=9000, my_chat_member=event))


def test_telegram_is_asked_for_block_updates(dp):
    assert "my_chat_member" in dp.resolve_used_update_types()


async def test_block_and_unblock_are_remembered(client, sessionmaker):
    await client.say("/start")
    await member_update(client, "kicked")
    assert await blocked(sessionmaker)
    await member_update(client, "member")
    assert not await blocked(sessionmaker)


async def test_any_update_from_a_user_proves_the_bot_is_not_blocked(client, sessionmaker):
    await client.say("/start")
    async with sessionmaker() as session:
        await Uow(session).users.mark_blocked([USER_ID])
        await session.commit()
    await client.say("привет")
    assert not await blocked(sessionmaker)
