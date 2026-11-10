"""One order of videos for the admin: who, why (what was paid or which game gave it), and every
video with its delivery. Each part falls back when its source row is gone: the foreign keys of
this data are `ON DELETE SET NULL`."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.games import Game, GamePlay, GamePrize
from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.shop import Order, User
from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.list_rows import OrderCard, PayInfo, PlayInfo, VideoItem, Who
from shop_bot.repos.stats import refunded


class OrderCardRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def card(self, order_id: int) -> OrderCard | None:
        found = (
            await self.session.execute(
                select(Order, User.username, User.first_name)
                .outerjoin(User, User.id == Order.user_id)
                .where(Order.id == order_id)
            )
        ).first()
        if found is None:
            return None
        order, username, first_name = found
        return OrderCard(
            order_id=order.id,
            who=Who(order.user_id, username, first_name),
            source=order.source,
            title=order.product_name,
            at=order.created_at,
            pay=await self._pay(order.id),
            play=await self._play(order.id),
            items=await self._items(order),
        )

    async def _pay(self, order_id: int) -> PayInfo | None:
        stmt = (
            select(Invoice, refunded().label("refunded"))
            .where(Invoice.order_id == order_id)
            .order_by(Invoice.id)
            .limit(1)
        )
        found = (await self.session.execute(stmt)).first()
        if found is None:
            return None
        invoice, gone = found
        return PayInfo(
            invoice.kind,
            invoice.item,
            invoice.method,
            invoice.stars,
            invoice.cents,
            invoice.promo_code,
            bool(gone),
        )

    async def _play(self, order_id: int) -> PlayInfo | None:
        stmt = (
            select(GamePlay, Game.title, GamePrize.title)
            .outerjoin(Game, Game.id == GamePlay.game_id)
            .outerjoin(GamePrize, GamePrize.id == GamePlay.prize_id)
            .where(GamePlay.order_id == order_id)
            .limit(1)
        )
        found = (await self.session.execute(stmt)).first()
        if found is None:
            return None
        play, game, prize = found
        return PlayInfo(game, play.free, play.videos_count, play.tries_count, prize)

    async def _items(self, order: Order) -> tuple[VideoItem, ...]:
        """The deliveries when there are any, else the issues, else the links the order holds."""
        sent = (
            await self.session.execute(
                select(VideoDelivery, VideoLink.url)
                .outerjoin(VideoLink, VideoLink.id == VideoDelivery.link_id)
                .where(VideoDelivery.order_id == order.id)
                .order_by(VideoDelivery.position)
            )
        ).all()
        if sent:
            return tuple(
                VideoItem(
                    row.link_id,
                    link_url or row.url,
                    row.status,
                    row.attempts,
                    row.last_error,
                    row.started_at or row.created_at,
                )
                for row, link_url in sent
            )
        issued = (
            await self.session.execute(
                select(VideoIssue.link_id, VideoLink.url)
                .join(VideoLink, VideoLink.id == VideoIssue.link_id)
                .where(VideoIssue.order_id == order.id)
                .order_by(VideoIssue.id)
            )
        ).all()
        if issued:
            return tuple(VideoItem(int(link), str(url)) for link, url in issued)
        return tuple(VideoItem(None, line.strip()) for line in order.content.splitlines() if line)
