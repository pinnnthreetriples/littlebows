"""«💬 Поддержка»: the user's message (text, photo, video, any) is copied to the admins."""

import logging

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import Message

from shop_bot.config import Settings
from shop_bot.keyboards.builder import to_markup
from shop_bot.repos.uow import Uow
from shop_bot.services.notify import admin_targets, who
from shop_bot.services.render import BtnSpec

logger = logging.getLogger(__name__)


async def forward(bot: Bot, config: Settings, uow: Uow, message: Message, user_id: int) -> bool:
    """A note about who wrote (with a button to answer), then the message itself, to every admin
    chat. False when it reached none."""
    header = f"💬 Сообщение в поддержку от {await who(uow, user_id)}"
    answer = [[BtnSpec("💬 Ответить", url=f"tg://user?id={user_id}")]]
    delivered = False
    for chat_id in await admin_targets(uow, config):
        try:
            await bot.send_message(chat_id, header, reply_markup=to_markup(answer))
            await bot.copy_message(chat_id, message.chat.id, message.message_id)
            delivered = True
        except TelegramAPIError as error:
            logger.warning("Support message to %s failed: %s", chat_id, error)
    return delivered
