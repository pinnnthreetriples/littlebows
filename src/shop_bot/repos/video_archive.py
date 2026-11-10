"""Owner-scoped receipts with the original sent media snapshot when one exists."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.video_history import received


@dataclass(frozen=True)
class ArchiveVideo:
    issue_id: int
    url: str
    at: datetime
    file_id: str | None
    media_kind: str | None


def _query(user_id: int):
    sent = (
        select(VideoDelivery.id)
        .where(
            VideoDelivery.order_id == VideoIssue.order_id,
            VideoDelivery.link_id == VideoIssue.link_id,
            VideoDelivery.status == "sent",
        )
        .order_by(VideoDelivery.id.desc())
        .limit(1)
        .correlate(VideoIssue)
        .scalar_subquery()
    )
    return (
        select(VideoIssue, VideoLink, VideoDelivery)
        .join(VideoLink, VideoLink.id == VideoIssue.link_id)
        .outerjoin(VideoDelivery, VideoDelivery.id == sent)
        .where(VideoIssue.user_id == user_id, received())
        .order_by(VideoIssue.id.desc())
    )


def _item(issue: VideoIssue, link: VideoLink, sent: VideoDelivery | None) -> ArchiveVideo:
    cached = sent if sent and sent.file_id else link
    return ArchiveVideo(
        issue_id=issue.id,
        url=sent.url if sent else link.url,
        at=issue.created_at,
        file_id=cached.file_id,
        media_kind=cached.media_kind,
    )


async def items(session: AsyncSession, user_id: int) -> list[ArchiveVideo]:
    rows = await session.execute(_query(user_id))
    return [_item(issue, link, sent) for issue, link, sent in rows.all()]


async def owned(session: AsyncSession, user_id: int, issue_id: int) -> ArchiveVideo | None:
    row = (await session.execute(_query(user_id).where(VideoIssue.id == issue_id))).one_or_none()
    return _item(*row) if row is not None else None
