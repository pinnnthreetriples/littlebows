from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.video_starter import VideoStarterRepo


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

    async def started(self, order_id: int) -> bool:
        """A video of the order has left the queue (the dispatcher took it once the hold was over):
        it may be in the chat already, so it can no longer be sold."""
        stmt = select(VideoDelivery.id).where(
            VideoDelivery.order_id == order_id,
            (VideoDelivery.status != "pending") | VideoDelivery.started_at.is_not(None),
        )
        return await self.session.scalar(stmt.limit(1)) is not None

    async def _positions(
        self, order: Order, picked: list[tuple[VideoIssue, VideoLink]]
    ) -> set[int]:
        # A channel migration can change a link's URL after the draw. Issue order is stable.
        ids = {issue.id for issue, _ in picked}
        return {i for i, (issue, _) in enumerate(await self.cards(order.id)) if issue.id in ids}

    async def take_out(self, order: Order, sold: list[tuple[VideoIssue, VideoLink]]) -> list[str]:
        """The sold videos leave the order: their issues are deleted (so the player does not own
        them and the next pick may give them again, as for any unsent video) and so are their
        places in the delivery queue; the kept ones move up to close the gaps, as the queue's
        positions are the lines of `order.content`. Returns the lines that stay."""
        removed = await self._positions(order, sold)
        await self.session.execute(
            delete(VideoIssue).where(VideoIssue.id.in_([issue.id for issue, _ in sold]))
        )
        # a beginners' video given back comes next in the player's plan, not lost to it
        await VideoStarterRepo(self.session).give_back(order.user_id, {link.id for _, link in sold})
        lines = order.content.splitlines()
        moved: dict[int, int] = {}
        for index in range(len(lines)):
            if index not in removed:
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

    async def split_off(
        self, order: Order, rest: Order, moved: list[tuple[VideoIssue, VideoLink]], until: datetime
    ) -> None:
        """The `moved` videos leave `order` for `rest` (an order added just before): their issues
        (the player still holds them) and their places in the queue, which wait until `until`. The
        videos that stay move up, as in `take_out`."""
        removed = await self._positions(order, moved)
        for issue, _ in moved:
            issue.order_id = rest.id
        lines = order.content.splitlines()
        rows = await self.session.scalars(
            select(VideoDelivery)
            .where(VideoDelivery.order_id == order.id)
            .order_by(VideoDelivery.position)
        )
        kept = [i for i in range(len(lines)) if i not in removed]
        gone = sorted(removed)
        for row in list(rows):
            if row.position in removed:
                row.order_id, row.position, row.next_attempt_at = (
                    rest.id,
                    gone.index(row.position),
                    until,
                )
            else:
                row.position = kept.index(row.position)
            await self.session.flush()  # one by one: (order, position) is unique
        order.content = "\n".join(lines[i] for i in kept)
        rest.content = "\n".join(lines[i] for i in gone)
