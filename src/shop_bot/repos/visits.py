import logging

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.visits import SectionVisit

logger = logging.getLogger(__name__)


class VisitsRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def mark(self, user_id: int, section: str) -> None:
        """Records the first visit of the user to the section; the later ones change nothing and
        write nothing. A failure (a locked database) is logged and never reaches the screen: the
        insert is in a savepoint, so the caller's transaction stays usable."""
        try:
            known = await self.session.scalar(
                select(SectionVisit.user_id).where(
                    SectionVisit.user_id == user_id, SectionVisit.section == section
                )
            )
            if known is not None:
                return
            async with self.session.begin_nested():
                stmt = insert(SectionVisit).values(user_id=user_id, section=section)
                await self.session.execute(stmt.on_conflict_do_nothing())
        except SQLAlchemyError:
            logger.warning(
                "Could not record the visit to %s of %s", section, user_id, exc_info=True
            )
