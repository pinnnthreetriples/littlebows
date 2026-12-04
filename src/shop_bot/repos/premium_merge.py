"""Two copies of one file are merged into one video (repos/video_capture.py, video_source_bindings.py).
An offer follows its video; two videos that both have an offer cannot become one."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.premium import PremiumOffer


async def conflict(session: AsyncSession, survivor_id: int, duplicate_id: int) -> bool:
    """Both videos have an offer: the merge is refused, the videos stay apart."""
    stmt = (
        select(func.count())
        .select_from(PremiumOffer)
        .where(PremiumOffer.link_id.in_((survivor_id, duplicate_id)))
    )
    return int(await session.scalar(stmt) or 0) > 1
