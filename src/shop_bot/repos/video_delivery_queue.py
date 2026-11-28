"""Queue every means of accessing a video for buyers with an ordered starter plan."""

from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.video_starter import VideoStarterItem
from shop_bot.repos.video_aliases import normalize, targets
from shop_bot.services.channel_posts import is_telegram_url, parse_post
from shop_bot.services.discord_archive import parse_jump


async def rows_for(
    session: AsyncSession, order: Order, not_before: datetime | None
) -> tuple[list[dict[str, Any]], bool]:
    existing = set(
        await session.scalars(
            select(VideoDelivery.position).where(VideoDelivery.order_id == order.id)
        )
    )
    ordered = await session.scalar(
        select(VideoStarterItem.user_id).where(VideoStarterItem.user_id == order.user_id).limit(1)
    )
    rows: list[dict[str, Any]] = []
    for position, line in enumerate(order.content.splitlines()):
        url = line.strip()
        post = parse_post(url)
        discord = parse_jump(url) is not None
        external = bool(ordered is not None and url and not is_telegram_url(url) and not discord)
        if position in existing or not (post or external or discord):
            continue
        row: dict[str, Any] = dict(
            order_id=order.id,
            position=position,
            url=url,
            status="pending",
            attempts=0,
            last_error="",
            media_kind="external" if external else ("discord" if discord else None),
        )
        if not_before is not None:
            row["next_attempt_at"] = not_before
        rows.append(row)
    sources = await targets(session, [row["url"] for row in rows])
    for row in rows:
        link = sources.get(normalize(row["url"]))
        row.update(link_id=link.id if link else None, file_id=link.file_id if link else None)
        if row["media_kind"] not in ("external", "discord"):
            row["media_kind"] = link.media_kind if link else None
    return rows, bool(existing)
