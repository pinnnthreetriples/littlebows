"""Telegram tells the bot when a user blocks or unblocks it: the shop stops writing to them, or
sends at once the videos that waited (repos/video_parking.py)."""

from aiogram import F, Router
from aiogram.enums import ChatMemberStatus
from aiogram.types import ChatMemberUpdated

from shop_bot.repos.uow import Uow


async def on_member(event: ChatMemberUpdated, uow: Uow) -> None:
    if event.new_chat_member.status == ChatMemberStatus.KICKED:
        await uow.users.mark_blocked([event.chat.id])
    else:
        await uow.users.unblock(event.chat.id)


def register(router: Router) -> None:
    router.my_chat_member.register(on_member, F.chat.type == "private")
