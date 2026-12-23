"""The messages that brought the keys under the chat, for the tests about the menu."""

from shop_bot.services.live_screen import SLOTS
from tests.handlers.harness import Chatter

KEYS = ["🎬 Купить видео", "🍀 Зона удачи"]


def menu_messages(client: Chatter) -> list[int]:
    """The ids of the messages that brought the keys under the chat."""
    calls = client.session.calls
    return [
        client.session.sent_ids[id(c)]
        for c in calls
        if id(c) in client.session.sent_ids
        and getattr(c, "reply_markup", None) is not None
        and type(c.reply_markup).__name__ == "ReplyKeyboardMarkup"
    ]


def deleted(client: Chatter) -> set[int]:
    return {c.message_id for c in client.session.calls if type(c).__name__ == "DeleteMessage"}


async def lose_menu(chat_id: int) -> None:
    """A chat from before the menu's message was remembered: the bot knows of no keys there."""
    await SLOTS.storage.set_data(SLOTS._menu(chat_id), {})


async def age_menu(chat_id: int) -> None:
    """The keys were brought long ago and not used since: the chat may have been cleared."""
    await SLOTS.storage.set_data(SLOTS._menu(chat_id), {"id": await SLOTS.menu(chat_id), "at": 0})
