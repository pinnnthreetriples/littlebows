"""Protect starter positions before deactivating any video in an admin batch."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_starter import VideoStarterItem, VideoStarterPlan, VideoStarterSlot
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.settings import SettingsRepo
from shop_bot.repos.video_starter import COUNT, ENABLED


class VideoRemovalBlocked(Exception):
    def __init__(self, offer_videos: int, buyers: int) -> None:
        self.offer_videos = offer_videos
        self.buyers = buyers
        super().__init__("Videos are required by starter sequences")


async def protect_starter_items(session: AsyncSession, link_ids: set[int]) -> None:
    settings = SettingsRepo(session)
    offer_videos = 0
    if await settings.get_bool(ENABLED, fresh=True):
        offer_videos = int(
            await session.scalar(
                select(func.count(func.distinct(VideoStarterSlot.link_id)))
                .join(VideoLink, VideoLink.id == VideoStarterSlot.link_id)
                .where(
                    VideoStarterSlot.position < await settings.get_int(COUNT, fresh=True),
                    VideoLink.id.in_(link_ids),
                    VideoLink.active.is_(True),
                )
            )
            or 0
        )
    buyers = int(await session.scalar(select(func.count()).select_from(_buyers(link_ids))) or 0)
    if offer_videos or buyers:
        raise VideoRemovalBlocked(offer_videos, buyers)


def _buyers(link_ids: set[int]):
    active = select(VideoLink.id).where(VideoLink.id.in_(link_ids), VideoLink.active.is_(True))
    frozen = (
        select(VideoStarterItem.user_id)
        .join(VideoStarterPlan)
        .where(
            VideoStarterItem.position >= VideoStarterPlan.next_position,
            VideoStarterItem.position < VideoStarterPlan.target_count,
            VideoStarterItem.link_id.in_(active),
        )
    )
    # A paid plan without a snapshot recovers the first original N slots from today's order,
    # even when new offers are off. Protect that recovery path just like a frozen snapshot.
    waiting = select(VideoStarterPlan.user_id).where(
        VideoStarterPlan.target_count > 0,
        VideoStarterPlan.next_position == 0,
        ~select(VideoStarterItem.user_id)
        .where(VideoStarterItem.user_id == VideoStarterPlan.user_id)
        .exists(),
        select(VideoStarterSlot.position)
        .where(
            VideoStarterSlot.position < VideoStarterPlan.target_count,
            VideoStarterSlot.link_id.in_(active),
        )
        .exists(),
    )
    # A chest or card can still return to a frozen plan after the global offer is disabled.
    held = (
        select(VideoStarterItem.user_id)
        .join(
            VideoIssue,
            (VideoIssue.user_id == VideoStarterItem.user_id)
            & (VideoIssue.link_id == VideoStarterItem.link_id),
        )
        .join(Order, Order.id == VideoIssue.order_id)
        .where(
            VideoStarterItem.link_id.in_(active),
            Order.source == "game",
            Order.status.in_(("pending", "delivering")),
        )
    )
    return frozen.union(waiting, held).subquery()
