"""Real WAL database races must not duplicate accepted questions or confirmed answers."""

import asyncio
from datetime import UTC, datetime

from aiogram.types import Chat, Message, User

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import support, support_admin
from shop_bot.services.errors import Notice
from tests.handlers.harness import TEST_TOKEN

CLIENT = 101
ADMIN = 42


def question(number: int) -> Message:
    return Message(
        message_id=number,
        date=datetime.now(UTC),
        text="question",
        chat=Chat(id=CLIENT, type="private"),
        from_user=User(id=CLIENT, first_name="c", is_bot=False),
    )


def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN, ADMIN + 1))


async def test_same_question_accepted_by_parallel_handlers_once(filedb):
    async with filedb() as session:
        uow = Uow(session)
        await uow.users.touch(CLIENT, None, "Customer", None)
        await uow.commit()

    async def accept():
        async with filedb() as session:
            return (await support.accept(Uow(session), config(), question(1), CLIENT)).id

    ids = await asyncio.gather(accept(), accept())
    assert ids[0] == ids[1]
    async with filedb() as session:
        uow = Uow(session)
        thread = await uow.support.thread_for_user(CLIENT)
        assert len(await uow.support.history(thread.id)) == 1


async def test_double_send_confirmation_in_parallel_queues_one_answer(filedb):
    async with filedb() as session:
        uow = Uow(session)
        incoming = await support.accept(uow, config(), question(1), CLIENT)
        token = await support_admin.acquire(uow, config(), incoming.thread_id, ADMIN)
        draft = await support_admin.draft(
            uow, config(), incoming.thread_id, ADMIN, token, question(2)
        )
        draft_id = draft.id
        await uow.commit()

    async def confirm():
        async with filedb() as session:
            uow = Uow(session)
            outgoing = await support_admin.confirm(uow, config(), draft_id, ADMIN, token)
            await uow.commit()
            return outgoing.id

    ids = await asyncio.gather(confirm(), confirm())
    assert ids[0] == ids[1]
    async with filedb() as session:
        uow = Uow(session)
        assert len(await uow.support.outbox(ids[0])) == 2


async def test_parallel_operators_only_one_obtains_reservation(filedb):
    async with filedb() as session:
        incoming = await support.accept(Uow(session), config(), question(1), CLIENT)
        thread_id = incoming.thread_id

    async def reserve(actor):
        async with filedb() as session:
            uow = Uow(session)
            try:
                token = await support_admin.acquire(uow, config(), thread_id, actor)
                await uow.commit()
                return token
            except Notice:
                await uow.rollback()
                return None

    tokens = await asyncio.gather(reserve(ADMIN), reserve(ADMIN + 1))
    assert sum(token is not None for token in tokens) == 1
