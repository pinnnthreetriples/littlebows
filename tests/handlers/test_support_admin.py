"""Administrative support workflows: draft confirmation, context and queue controls."""

from sqlalchemy import select

from shop_bot.db.models.support import SupportDraft, SupportMessage, SupportOutbox
from shop_bot.handlers.admin.support_panels import support_cb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID, Chatter


async def question(client: Chatter, text: str = "Где заказ?", message_id: int = 80) -> None:
    await client.say("/start")
    await client.tap("💬 Поддержка")
    await client.press("✍️ Задать вопрос")
    await client.say(text, message_id=message_id)


async def thread_id(maker) -> int:
    async with maker() as session:
        thread = await Uow(session).support.thread_for_user(USER_ID)
        assert thread is not None
        return thread.id


async def draft_id(maker) -> int:
    async with maker() as session:
        value = await session.scalar(select(SupportDraft).order_by(SupportDraft.id.desc()))
        assert value is not None
        return value.id


async def test_support_queue_search_history_and_close(admin, client, sessionmaker) -> None:
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press("💬 Поддержка")
    assert "Ждут ответа: 1" in admin.text() and "Где заказ?" in admin.text()
    await admin.press("🔎 Найти переписку")
    await admin.say(f"#{tid}")
    assert "Где заказ?" in admin.text() and "Ждёт ответа" in admin.text()
    await admin.press("Закрыть вопрос")
    assert "история сохранится" in admin.text()
    await admin.press("✅ Закрыть")
    assert "Закрыто" in admin.text() and "Где заказ?" in admin.text()
    await client.say("Ещё вопрос", message_id=81)
    await admin.press_data(support_cb("card", tid))
    assert "Ждёт ответа" in admin.text() and "Ещё вопрос" in admin.text()


async def test_reply_needs_confirmation_and_refresh_after_new_question(admin, client, sessionmaker):
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(support_cb("reply", tid))
    assert "Где заказ?" in admin.text()
    await admin.say("Заказ отправлен", message_id=901)
    did = await draft_id(sessionmaker)
    await client.say("Уточню адрес", message_id=81)
    await admin.press_data(support_cb("send", did))
    assert "нов" in admin.alerts()[-1].lower()
    async with sessionmaker() as session:
        assert (
            await session.scalar(select(SupportMessage).where(SupportMessage.direction == "out"))
            is None
        )
    await admin.press_data(support_cb("preview", did))
    previews = [getattr(call, "text", "") or "" for call in admin.session.calls]
    assert any("Уточню адрес" in text and "Предпросмотр" in text for text in previews)
    await admin.press_data(support_cb("send", did))
    await admin.press_data(support_cb("send", did))
    async with sessionmaker() as session:
        outgoing = list(
            (
                await session.scalars(
                    select(SupportMessage).where(SupportMessage.direction == "out")
                )
            ).all()
        )
        assert len(outgoing) == 1
        assert outgoing[0].reply_to_client_message_id > 0
        thread = await Uow(session).support.get_thread(tid)
        assert thread is not None and thread.waiting_since is not None


async def test_admin_cancellation_never_sends_a_draft(admin, client, sessionmaker) -> None:
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(support_cb("reply", tid))
    await admin.say("Не отправлять", message_id=902)
    await admin.press_data(support_cb("cancel", tid))
    async with sessionmaker() as session:
        assert (
            await session.scalar(select(SupportMessage).where(SupportMessage.direction == "out"))
            is None
        )
        assert await Uow(session).support.lease(tid) is None


async def test_unknown_delivery_requires_explicit_repeat(admin, client, sessionmaker) -> None:
    await question(client)
    tid = await thread_id(sessionmaker)
    await admin.say("/admin")
    await admin.press_data(support_cb("reply", tid))
    await admin.say("Ответ", message_id=903)
    did = await draft_id(sessionmaker)
    await admin.press_data(support_cb("send", did))
    async with sessionmaker() as session:
        job = await session.scalar(select(SupportOutbox).where(SupportOutbox.kind == "reply"))
        assert job is not None
        job.state = "unknown"
        jid = job.id
        await session.commit()
    await admin.press_data(support_cb())
    assert "результат неизвестен 1" in admin.text()
    await admin.press_data(support_cb("delivery", jid))
    assert "могло дойти" in admin.text()
    await admin.press("Повторить с риском дубля")
    async with sessionmaker() as session:
        job = await Uow(session).support.get_outbox(jid)
        assert job is not None and job.state == "unknown"
    await admin.press("Подтверждаю")
    async with sessionmaker() as session:
        job = await Uow(session).support.get_outbox(jid)
        assert job is not None and job.state == "pending"
