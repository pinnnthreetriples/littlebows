from datetime import datetime

from sqlalchemy import CursorResult, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.video_widget import VideoWidgetCard

OPEN = ("sending", "active")
Card = VideoWidgetCard


def _hit(result: object) -> bool:
    return isinstance(result, CursorResult) and result.rowcount == 1


class VideoWidgetRepo:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, card_id: int) -> Card | None:
        return await self.session.get(Card, card_id, populate_existing=True)

    async def by_message(self, chat_id: int, message_id: int) -> Card | None:
        stmt = select(Card).where(Card.chat_id == chat_id, Card.message_id == message_id)
        return await self.session.scalar(stmt.execution_options(populate_existing=True))

    async def create(self, user_id: int, chat_id: int, lang: str, version: int, count: int) -> Card:
        """A card about to be sent; the user's earlier open cards are closed in the same write."""
        await self.close_open(user_id)
        card = Card(
            user_id=user_id,
            chat_id=chat_id,
            lang=lang,
            template_version=version,
            count=count,
            status="sending",
        )
        self.session.add(card)
        await self.session.flush()
        return card

    async def close_open(self, user_id: int) -> list[int]:
        """Closes the user's cards that are still open; their ids, so the messages can go."""
        stmt = select(Card.id).where(Card.user_id == user_id, Card.status.in_(OPEN))
        ids = list((await self.session.scalars(stmt)).all())
        if ids:
            await self.session.execute(
                update(Card).where(Card.id.in_(ids)).values(status="closed", rev=Card.rev + 1)
            )
        return ids

    async def activate(self, card_id: int, message_id: int) -> None:
        await self.session.execute(
            update(Card).where(Card.id == card_id).values(status="active", message_id=message_id)
        )

    async def settle(self, card_id: int, status: str) -> None:
        """The state of a card whose send did not end well: "uncertain", or "closed"."""
        await self.session.execute(update(Card).where(Card.id == card_id).values(status=status))

    async def forget(self, card_id: int) -> None:
        card = await self.session.get(Card, card_id)
        if card is not None:
            await self.session.delete(card)
            await self.session.flush()

    async def choose(self, card_id: int, rev: int, count: int, *, detach: bool = False) -> bool:
        """The count of an active card, only when the widget's revision is the current one.
        `detach` lets go of the card's open invoice (the buyer is choosing again; the invoice
        itself stays payable)."""
        stmt = update(Card).where(Card.id == card_id, Card.rev == rev, Card.status == "active")
        values: dict[str, object] = {"count": count, "rev": Card.rev + 1}
        if detach:
            values["invoice_id"] = None
        return _hit(await self.session.execute(stmt.values(**values)))

    async def accept(
        self, card_id: int, nonce: str, kind: str, count: int, total: int, now: datetime
    ) -> bool:
        """Takes the one purchase operation of the card; False when another one is running.

        One conditional UPDATE, so two requests at once (any process) get one True."""
        free = Card.op_status.is_(None) | Card.op_status.in_(("done", "failed"))
        stmt = update(Card).where(Card.id == card_id, Card.status == "active", free)
        done = await self.session.execute(
            stmt.values(
                op_nonce=nonce,
                op_kind=kind,
                op_count=count,
                op_total=total,
                op_status="accepted",
                op_invoice_id=None,
                op_at=now,
                rev=Card.rev + 1,
            )
        )
        return _hit(done)

    async def finish(
        self, card_id: int, nonce: str, status: str, now: datetime, invoice_id: int | None = None
    ) -> bool:
        """Ends the accepted operation `nonce` (done or failed) and marks the card for the
        publisher. A done one with an invoice also points the card at it."""
        values: dict[str, object] = {
            "op_status": status,
            "rev": Card.rev + 1,
            "dirty": True,
            "dirty_at": now,
        }
        if invoice_id is not None:
            values.update(op_invoice_id=invoice_id, invoice_id=invoice_id)
        stmt = update(Card).where(
            Card.id == card_id, Card.op_nonce == nonce, Card.op_status == "accepted"
        )
        return _hit(await self.session.execute(stmt.values(**values)))

    async def clear_failure(self, card_id: int) -> None:
        stmt = update(Card).where(Card.id == card_id, Card.op_status == "failed")
        await self.session.execute(stmt.values(op_status=None, rev=Card.rev + 1))

    async def link_order(self, card_id: int, order_id: int) -> None:
        await self.session.execute(update(Card).where(Card.id == card_id).values(order_id=order_id))
