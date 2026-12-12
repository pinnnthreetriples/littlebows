from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.web_chat import WebAccess, WebGuest
from shop_bot.services.lifetime import utc_now


class WebChatRepo:
    """Who may open the web version of the bot (services/web_access.py)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def access(self, user_id: int) -> WebAccess | None:
        return await self.session.get(WebAccess, user_id)

    async def ensure(self, user_id: int) -> WebAccess:
        found = await self.session.get(WebAccess, user_id)
        if found is None:
            found = WebAccess(user_id=user_id, version=1)
            self.session.add(found)
            await self.session.flush()
        return found

    async def by_code(self, code_hash: str) -> WebAccess | None:
        return await self.session.scalar(select(WebAccess).where(WebAccess.code_hash == code_hash))

    async def guest(self, guest_id: int) -> WebGuest | None:
        return await self.session.get(WebGuest, guest_id)

    async def guests_merged_into(self, user_id: int) -> int:
        """How many guests of the site moved into this Telegram account."""
        stmt = select(func.count()).select_from(WebGuest).where(WebGuest.merged_into == user_id)
        return await self.session.scalar(stmt) or 0

    async def claim(self, guest_id: int, user_id: int) -> bool:
        """Marks the guest moved into `user_id` unless it moved already, in one statement: of two
        accounts opening one guest's link at once only one gets it."""
        stmt = (
            update(WebGuest)
            .where(WebGuest.id == guest_id, WebGuest.merged_into.is_(None))
            .values(merged_into=user_id, merged_at=utc_now())
            .execution_options(synchronize_session=False)
        )
        return getattr(await self.session.execute(stmt), "rowcount", 0) == 1

    async def add_guest(self, guest_id: int) -> None:
        self.session.add(WebGuest(id=guest_id))
        await self.session.flush()

    async def logged_in(self, access: WebAccess) -> None:
        access.last_login_at = datetime.now(UTC).replace(tzinfo=None)
