"""Calls the admin sections and typed-value handlers in the test's own task, with a real Uow.

Coverage's default tracer loses the lines that follow a database call when a handler runs inside
the dispatcher's task; the screens and inputs below are called here the way the panel's own
tests did, so the lines they run are counted."""

from datetime import datetime
from typing import Any

from aiogram import Bot
from aiogram.fsm.context import FSMContext
from aiogram.fsm.storage.base import StorageKey
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.types import Chat, Message, MessageEntity, User

from shop_bot.config import Settings
from shop_bot.handlers.context import Ctx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, RecordingSession


class Panel:
    """One admin looking at the panel: press a button, type a value, read the answer."""

    def __init__(self, uow: Uow, maker: Any = None, **settings: Any) -> None:
        self.bot = Bot(TEST_TOKEN, session=RecordingSession())
        self.config = Settings(bot_token=TEST_TOKEN, admin_ids=frozenset({ADMIN_ID}), **settings)
        key = StorageKey(bot_id=1, chat_id=ADMIN_ID, user_id=ADMIN_ID)
        self.state = FSMContext(MemoryStorage(), key)
        self.ctx = Ctx(
            bot=self.bot,
            uow=uow,
            state=self.state,
            config=self.config,
            user_id=ADMIN_ID,
            edit_mode=False,
            is_admin=True,
            maker=maker,
        )

    async def close(self) -> None:
        await self.bot.session.close()

    def message(self, text: str, entities: list[MessageEntity] | None = None) -> Message:
        message = Message(
            message_id=5,
            date=datetime.now(),
            chat=Chat(id=ADMIN_ID, type="private"),
            from_user=User(id=ADMIN_ID, is_bot=False, first_name="Админ"),
            text=text,
            entities=entities,
        )
        return message.as_(self.bot)

    async def input_payload(self) -> dict[str, Any]:
        return (await self.state.get_data())["admin_input"]


def packed(section: str, action: str = "list", item_id: int = 0, value: str = "") -> AdmCb:
    return AdmCb(section=section, action=action, item_id=item_id, value=value)


def labels(screen: Rendered) -> list[str]:
    return [b.text for row in screen.rows for b in row]


def calls(screen: Rendered) -> list[str]:
    return [b.callback for row in screen.rows for b in row if b.callback]


async def repeat_made(panel: Panel, *texts: str, step: int = 0, **fields: Any) -> Any:
    """A repeating broadcast with these messages: finished (`step` 0) or left on a wizard step."""
    from shop_bot.services.repeat import manage

    content = [{"kind": "text", "file_id": None, "text": t, "entities": []} for t in texts]
    uow = panel.ctx.uow
    broadcast = await manage.create(uow, content[0])
    for more in content[1:]:
        await manage.add_message(uow, broadcast, more)
    broadcast.step = step
    broadcast.title = texts[0]
    for name, value in fields.items():
        setattr(broadcast, name, value)
    await uow.flush()
    return broadcast
