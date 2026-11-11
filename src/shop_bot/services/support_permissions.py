"""Fresh authorization and ownership checks for persistent support actions."""

from datetime import UTC, datetime

from shop_bot.config import Settings
from shop_bot.db.models.support import SupportDraft, SupportLease, SupportThread
from shop_bot.repos.uow import Uow
from shop_bot.services import admins
from shop_bot.services.errors import Notice


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


async def operator(uow: Uow, config: Settings, actor: int) -> None:
    if not await admins.is_admin(uow, config, actor):
        raise Notice("Доступ закрыт.")


async def thread(uow: Uow, thread_id: int) -> SupportThread:
    result = await uow.support.get_thread(thread_id)
    if result is None:
        raise Notice("Диалог не найден.")
    return result


async def lease(uow: Uow, thread_id: int, actor: int, token: str) -> SupportLease:
    value = await uow.support.lease(thread_id)
    if (
        value is None
        or value.admin_id != actor
        or value.token != token
        or value.expires_at <= utcnow()
    ):
        raise Notice(
            "Резерв ответа истёк или диалог забрал другой администратор. Откройте его снова."
        )
    return value


async def draft(uow: Uow, draft_id: int, actor: int) -> SupportDraft:
    value = await uow.support.get_draft(draft_id)
    if value is None or value.admin_id != actor:
        raise Notice("Черновик не найден.")
    if value.message_id is None and value.expires_at <= utcnow():
        await uow.delete(value)
        raise Notice("Срок хранения черновика истёк. Подготовьте ответ заново.")
    return value
