"""Audited conversation lifecycle and explicit delivery recovery controls."""

from sqlalchemy import update

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportEvent, SupportOutbox, SupportThread
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.support_permissions import operator, thread, utcnow


async def _locked_thread(uow: Uow, thread_id: int) -> SupportThread:
    # Serialize lifecycle changes with intake before reading the cursor being closed.
    await uow.session.execute(
        update(SupportThread)
        .where(SupportThread.id == thread_id)
        .values(version=SupportThread.version)
        .execution_options(synchronize_session=False)
    )
    value = await thread(uow, thread_id)
    await uow.refresh(value)
    return value


async def close(
    uow: Uow,
    config: Settings,
    thread_id: int,
    actor: int,
    confirm: bool = False,
) -> None:
    await operator(uow, config, actor)
    value = await _locked_thread(uow, thread_id)
    if value.waiting_since is not None and not confirm:
        raise Notice("Есть сообщения без ответа. Подтвердите закрытие вопроса.")
    value.closed = True
    value.closed_message_id = value.last_client_message_id
    value.waiting_since = None
    value.version += 1
    value.updated_at = utcnow()
    uow.add(
        SupportEvent(
            thread_id=thread_id,
            actor_id=actor,
            event="close",
            payload={"client_message_id": value.last_client_message_id},
        )
    )


async def reopen(uow: Uow, config: Settings, thread_id: int, actor: int) -> None:
    await operator(uow, config, actor)
    value = await _locked_thread(uow, thread_id)
    value.closed = False
    if value.last_client_message_id > value.answered_message_id:
        value.waiting_since = utcnow()
    value.updated_at = utcnow()
    value.version += 1
    uow.add(SupportEvent(thread_id=thread_id, actor_id=actor, event="reopen", payload={}))


async def _job(uow: Uow, outbox_id: int) -> SupportOutbox:
    value = await uow.session.get(SupportOutbox, outbox_id)
    if value is None or value.kind != "reply":
        raise Notice("Отправка не найдена.")
    return value


async def retry(
    uow: Uow,
    config: Settings,
    outbox_id: int,
    actor: int,
    confirm_unknown: bool = False,
) -> None:
    await operator(uow, config, actor)
    value = await _job(uow, outbox_id)
    if value.state == "unknown" and not confirm_unknown:
        raise Notice("Сообщение могло дойти. Подтвердите повтор с риском дубля.")
    if value.state not in {"failed", "unknown"}:
        raise Notice("Эту отправку сейчас нельзя повторить.")
    original = value.state
    result = await uow.session.execute(
        update(SupportOutbox)
        .where(
            SupportOutbox.id == outbox_id,
            SupportOutbox.state == original,
        )
        .values(
            state="pending",
            next_attempt_at=utcnow(),
            lease_token=None,
            lease_until=None,
            attempts=0,
            error="",
            actor_id=actor,
        )
    )
    if getattr(result, "rowcount", 0) != 1:
        raise Notice("Состояние отправки изменилось. Обновите диалог.")
    uow.add(
        SupportEvent(
            thread_id=value.thread_id,
            actor_id=actor,
            event="retry",
            payload={
                "outbox_id": outbox_id,
                "previous_state": original,
                "duplicate_risk": confirm_unknown,
            },
        )
    )


async def cancel(uow: Uow, config: Settings, outbox_id: int, actor: int) -> None:
    await operator(uow, config, actor)
    value = await _job(uow, outbox_id)
    original = value.state
    if original not in {"pending", "retry_wait", "unknown", "failed"}:
        raise Notice("Отправка уже началась или завершилась: отмена невозможна.")
    result = await uow.session.execute(
        update(SupportOutbox)
        .where(
            SupportOutbox.id == outbox_id,
            SupportOutbox.state == original,
        )
        .values(state="cancelled", lease_token=None, lease_until=None)
    )
    if getattr(result, "rowcount", 0) != 1:
        raise Notice("Состояние отправки изменилось. Обновите диалог.")
    uow.add(
        SupportEvent(
            thread_id=value.thread_id,
            actor_id=actor,
            event="cancel",
            payload={"outbox_id": outbox_id, "previous_state": original},
        )
    )
