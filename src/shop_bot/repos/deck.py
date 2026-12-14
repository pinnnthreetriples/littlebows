from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink


class DeckRepo:
    """The videos of a won order while the player chooses which to sell (services/games/deck.py)."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def cards(self, order_id: int) -> list[tuple[VideoIssue, VideoLink]]:
        """The order's videos in the order they were given; the issue's id is the card's id."""
        stmt = (
            select(VideoIssue, VideoLink)
            .join(VideoLink, VideoLink.id == VideoIssue.link_id)
            .where(VideoIssue.order_id == order_id)
            .order_by(VideoIssue.id)
        )
        return [(issue, link) for issue, link in (await self.session.execute(stmt)).all()]

    async def take_out(self, order: Order, sold: list[tuple[VideoIssue, VideoLink]]) -> list[str]:
        """The sold videos leave the order: their issues are deleted (so the player does not own
        them and the next pick may give them again, as for any unsent video) and so are their
        places in the delivery queue; the kept ones move up to close the gaps, as the queue's
        positions are the lines of `order.content`. Returns the lines that stay."""
        urls = {link.url for _, link in sold}
        await self.session.execute(
            delete(VideoIssue).where(VideoIssue.id.in_([issue.id for issue, _ in sold]))
        )
        lines = order.content.splitlines()
        moved: dict[int, int] = {}
        for index, line in enumerate(lines):
            if line.strip() not in urls:
                moved[index] = len(moved)
        rows = await self.session.scalars(
            select(VideoDelivery)
            .where(VideoDelivery.order_id == order.id)
            .order_by(VideoDelivery.position)
        )
        for row in list(rows):
            if row.position in moved:
                row.position = moved[row.position]
            else:
                await self.session.delete(row)
            await self.session.flush()  # one by one: (order, position) is unique
        return [line for index, line in enumerate(lines) if index in moved]
