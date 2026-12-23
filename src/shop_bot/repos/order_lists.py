"""The lists of recipients of videos: who got what, grouped by order (one line is one person's
order, never one line per file). Two sources, kept apart on purpose:

* video issues (`video_issues`): every video ever handed out, gifts of the admin included;
* deliveries (`video_deliveries`): the sends of bought and won videos, one row per file; a gift
  has none (it goes out at once).
"""

from sqlalchemy import Select, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue
from shop_bot.repos.list_rows import OrderRow, Totals, Who
from shop_bot.repos.span import Span

# The key of a line: the order, or the lone issue whose order is gone (a negative number).
ISSUE_KEY = func.coalesce(VideoIssue.order_id, -VideoIssue.id)
SENT_AT = func.coalesce(VideoDelivery.started_at, VideoDelivery.created_at)


def link_ids(joined: str | None) -> tuple[int, ...]:
    """The links of one line: the archive's own order, the ones that are gone (0) last."""
    ids = [int(part) for part in (joined or "").split(",") if part]
    return tuple(sorted(ids, key=lambda link: (link == 0, link)))


async def game_titles(session: AsyncSession, order_ids: list[int]) -> dict[int, str]:
    """The game of every order that is a game prize, in one query."""
    if not order_ids:
        return {}
    stmt = (
        select(GamePlay.order_id, Game.title)
        .join(Game, Game.id == GamePlay.game_id)
        .where(GamePlay.order_id.in_(order_ids))
    )
    return {int(oid): str(title) for oid, title in await session.execute(stmt) if oid is not None}


def issues(stmt: Select, span: Span, source: str | None) -> Select:
    """The video issues of the span, of one order source or all: what «Выдано видео» counts."""
    stmt = (
        stmt.select_from(VideoIssue)
        .outerjoin(Order, Order.id == VideoIssue.order_id)
        .where(*span.bounds(VideoIssue.created_at, VideoIssue.user_id))
    )
    if source is not None:
        stmt = stmt.where(Order.source == source)
    return stmt


class OrderListRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def issued_totals(self, span: Span, source: str | None = None) -> Totals:
        """Videos handed out in the period (what «Выдано видео» counts), their recipients."""
        stmt = issues(
            select(
                func.count(distinct(ISSUE_KEY)),
                func.count(),
                func.count(distinct(VideoIssue.user_id)),
            ),
            span,
            source,
        )
        lines, videos, people = (await self.session.execute(stmt)).one()
        return Totals(rows=int(lines), items=int(videos), people=int(people))

    async def issued(
        self, span: Span, source: str | None, limit: int, offset: int
    ) -> list[OrderRow]:
        """The page of recipients, newest first."""
        newest = func.max(VideoIssue.created_at)
        stmt = issues(
            select(
                VideoIssue.order_id,
                VideoIssue.user_id,
                Order.source,
                User.username,
                User.first_name,
                newest,
                func.group_concat(VideoIssue.link_id),
            ),
            span,
            source,
        )
        stmt = (
            stmt.outerjoin(User, User.id == VideoIssue.user_id)
            .group_by(
                ISSUE_KEY,
                VideoIssue.order_id,
                VideoIssue.user_id,
                Order.source,
                User.username,
                User.first_name,
            )
            .order_by(newest.desc(), ISSUE_KEY.desc())
            .limit(limit)
            .offset(offset)
        )
        return await self._rows(stmt)

    def _deliveries(self, stmt: Select, status: str) -> Select:
        return (
            stmt.select_from(VideoDelivery)
            .join(Order, Order.id == VideoDelivery.order_id)
            .where(VideoDelivery.status == status)
        )

    async def delivery_totals(self, status: str) -> Totals:
        """Files in this status (what the counters of «Доставка» count) and who waits for them."""
        stmt = self._deliveries(
            select(
                func.count(distinct(VideoDelivery.order_id)),
                func.count(),
                func.count(distinct(Order.user_id)),
            ),
            status,
        )
        lines, files, people = (await self.session.execute(stmt)).one()
        return Totals(rows=int(lines), items=int(files), people=int(people))

    async def deliveries(self, status: str, limit: int, offset: int) -> list[OrderRow]:
        """Recipients with files in `status`, newest first; the time is when the send started,
        or when it was queued (the table keeps no moment of "sent")."""
        newest = func.max(SENT_AT)
        stmt = self._deliveries(
            select(
                VideoDelivery.order_id,
                Order.user_id,
                Order.source,
                User.username,
                User.first_name,
                newest,
                func.group_concat(func.coalesce(VideoDelivery.link_id, 0)),
            ),
            status,
        )
        stmt = (
            stmt.outerjoin(User, User.id == Order.user_id)
            .group_by(
                VideoDelivery.order_id, Order.user_id, Order.source, User.username, User.first_name
            )
            .order_by(newest.desc(), VideoDelivery.order_id.desc())
            .limit(limit)
            .offset(offset)
        )
        return await self._rows(stmt)

    async def _rows(self, stmt: Select) -> list[OrderRow]:
        found = (await self.session.execute(stmt)).all()
        games = await game_titles(self.session, [int(r[0]) for r in found if r[0] is not None])
        return [
            OrderRow(
                who=Who(int(user_id), username, first_name),
                at=at,
                link_ids=link_ids(joined),
                order_id=order_id,
                source=source,
                game=games.get(order_id) if order_id is not None else None,
            )
            for order_id, user_id, source, username, first_name, at, joined in found
        ]
