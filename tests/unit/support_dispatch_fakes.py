from datetime import datetime

from aiogram import Bot
from aiogram.methods import SendMediaGroup
from aiogram.types import Message

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportMessage, SupportOutbox
from shop_bot.repos.uow import Uow
from shop_bot.services.support_dispatch import now
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, RecordingSession


class SupportSession(RecordingSession):
    def __init__(self, failures=None):
        super().__init__()
        self.failures = list(failures or [])

    async def make_request(self, bot, method, timeout=None):
        if type(method).__name__.startswith("Send"):
            self.calls.append(method)
            if self.failures:
                failure = self.failures.pop(0)
                if failure:
                    raise failure
            if isinstance(method, SendMediaGroup):
                return [
                    Message(
                        message_id=next(self._ids),
                        date=datetime.now(),
                        chat={"id": method.chat_id, "type": "private"},
                    )
                    for _ in method.media
                ]
            return self._message_for(method)
        return await super().make_request(bot, method, timeout)


def configured():
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,))


def bot_with(session):
    return Bot(TEST_TOKEN, session=session)


async def queue_reply(maker, payload=None, label=False):
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(USER_ID, "tester", "Client", None)
        thread = await uow.support.thread_for_user(USER_ID, create=True)
        incoming = SupportMessage(
            thread_id=thread.id,
            author_id=USER_ID,
            direction="in",
            kind="text",
            text="Question",
            visible=True,
        )
        session.add(incoming)
        await session.flush()
        thread.last_client_message_id = incoming.id
        thread.waiting_since = now()
        reply = SupportMessage(
            thread_id=thread.id,
            author_id=ADMIN_ID,
            direction="out",
            kind="text",
            text="Answer",
            reply_to_client_message_id=incoming.id,
        )
        session.add(reply)
        await session.flush()
        parts = [{"type": "text", "text": "💬 Поддержка", "role": "label"}] if label else []
        parts.append({**(payload or {"type": "text", "text": "Answer"}), "role": "content"})
        for index, part in enumerate(parts):
            session.add(
                SupportOutbox(
                    thread_id=thread.id,
                    message_id=reply.id,
                    kind="reply",
                    recipient_id=USER_ID,
                    actor_id=ADMIN_ID,
                    operation_key=f"reply:{reply.id}:{index}",
                    payload={**part, "seen_client_version": 1},
                    next_attempt_at=now(),
                )
            )
        await session.commit()
        return thread.id, reply.id, incoming.id
