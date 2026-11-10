"""Bought and legacy archive fixtures, independent of random selection and payment transport."""

from sqlalchemy import delete, func, select

from shop_bot.db.models.shop import Order
from shop_bot.db.models.video_delivery import VideoDelivery, VideoSendGate
from shop_bot.db.models.videos import VideoIssue, VideoLink
from shop_bot.repos.uow import Uow
from tests.handlers.harness import USER_ID

POST = "https://t.me/c/1234567890/42"
MEDIA_METHODS = {"SendVideo", "SendDocument", "CopyMessage", "ForwardMessage", "SendMediaGroup"}


async def issued(
    maker,
    *,
    user_id=USER_ID,
    url=POST,
    file_id=None,
    media_kind="video",
    order_status=None,
    delivery_status=None,
    snapshot=None,
    active=True,
):
    async with maker() as session:
        uow = Uow(session)
        await uow.users.touch(user_id, "tester", "Тест", None)
        link = VideoLink(url=url, file_id=file_id, media_kind=media_kind, active=active)
        session.add(link)
        await session.flush()
        order = None
        if order_status is not None:
            order = Order(
                user_id=user_id,
                product_name="Видео ×1",
                price_cents=100,
                total_cents=100,
                status=order_status,
                content=url,
                source="video",
            )
            session.add(order)
            await session.flush()
        issue = VideoIssue(user_id=user_id, link_id=link.id, order_id=order.id if order else None)
        session.add(issue)
        if delivery_status is not None:
            assert order is not None
            session.add(
                VideoDelivery(
                    order_id=order.id,
                    position=0,
                    url=url,
                    link_id=link.id,
                    status=delivery_status,
                    file_id=snapshot,
                    media_kind=media_kind,
                )
            )
        await uow.commit()
        return issue.id


def media_calls(client):
    return [
        call
        for call in client.session.calls
        if type(call).__name__ in MEDIA_METHODS and call.chat_id == client.user_id
    ]


async def counts(maker):
    async with maker() as session:
        return tuple(
            [
                await session.scalar(select(func.count()).select_from(model))
                for model in (Order, VideoIssue, VideoDelivery)
            ]
        )


async def reset_rate(maker):
    async with maker() as session:
        await session.execute(delete(VideoSendGate))
        await session.commit()
