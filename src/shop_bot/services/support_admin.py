"""Operator reservations and public support actions; content delivery is always queued."""

from datetime import timedelta
from secrets import token_urlsafe

from sqlalchemy import delete, true
from sqlalchemy.dialects.sqlite import insert

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportEvent, SupportLease
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from shop_bot.services.support_actions import cancel as cancel
from shop_bot.services.support_actions import close as close
from shop_bot.services.support_actions import reopen as reopen
from shop_bot.services.support_actions import retry as retry
from shop_bot.services.support_drafts import confirm as confirm
from shop_bot.services.support_drafts import draft as draft
from shop_bot.services.support_drafts import review as review
from shop_bot.services.support_permissions import lease, operator, thread, utcnow


async def acquire(
    uow: Uow,
    config: Settings,
    thread_id: int,
    actor: int,
    takeover: bool = False,
) -> str:
    await operator(uow, config, actor)
    current = await thread(uow, thread_id)
    token = token_urlsafe(24)
    until = utcnow() + timedelta(seconds=getattr(config, "support_lease_seconds", 600))
    stmt = insert(SupportLease).values(
        thread_id=thread_id, admin_id=actor, token=token, expires_at=until
    )
    available = (SupportLease.expires_at <= utcnow()) | (SupportLease.admin_id == actor)
    result = await uow.session.execute(
        stmt.on_conflict_do_update(
            index_elements=["thread_id"],
            set_={"admin_id": actor, "token": token, "expires_at": until},
            where=true() if takeover else available,
        ).returning(SupportLease.token)
    )
    if result.scalar_one_or_none() is None:
        busy = await uow.support.lease(thread_id)
        raise Notice(f"Диалог уже в работе у администратора {busy.admin_id if busy else '—'}.")
    current.assigned_admin_id = actor
    uow.add(
        SupportEvent(
            thread_id=thread_id,
            actor_id=actor,
            event="takeover" if takeover else "acquire",
            payload={},
        )
    )
    await uow.flush()
    cached = await uow.support.lease(thread_id)
    if cached is not None:
        await uow.refresh(cached)
    return token


async def release(
    uow: Uow,
    config: Settings,
    thread_id: int,
    actor: int,
    token: str = "",
    *,
    unassign: bool = False,
) -> None:
    await operator(uow, config, actor)
    current = await thread(uow, thread_id)
    if unassign and current.assigned_admin_id == actor:
        current.assigned_admin_id = None
    stmt = delete(SupportLease).where(
        SupportLease.thread_id == thread_id, SupportLease.admin_id == actor
    )
    if token:
        await lease(uow, thread_id, actor, token)
        stmt = stmt.where(SupportLease.token == token)
    await uow.session.execute(stmt)
    uow.add(SupportEvent(thread_id=thread_id, actor_id=actor, event="release", payload={}))
