from aiogram import Bot
from aiogram.methods import CopyMessage, EditMessageMedia, SendDocument, SendVideo
from sqlalchemy import select, update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.repos.uow import Uow
from shop_bot.services import fulfil
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import TEST_TOKEN, RecordingSession
from tests.unit.stars_fakes import archive, invoice, row

POSTS = [f"https://t.me/c/1234567890/{n}" for n in range(1, 5)]


class FlakySession(RecordingSession):
    def __init__(self, error=None, fail_at=1):
        super().__init__()
        self.error, self.fail_at, self.attempted = error, fail_at, []

    async def make_request(self, bot, method, timeout=None):
        if isinstance(method, CopyMessage | EditMessageMedia | SendVideo | SendDocument):
            self.attempted.append(method)
            if len(self.attempted) == self.fail_at and self.error:
                raise self.error(method)
        return await super().make_request(bot, method, timeout)


def bot_with(session):
    return Bot(TEST_TOKEN, session=session)


async def queued(maker, count=2):
    await archive(maker, POSTS)
    invoice_id = await invoice(maker, status="paid", count=count)
    async with maker() as session:
        await fulfil.deliver(Uow(session), invoice_id)
    found = await row(maker, invoice_id)
    assert found.status == "delivering"
    return invoice_id, found.order_id


async def deliveries(maker):
    async with maker() as session:
        return list(await session.scalars(select(VideoDelivery).order_by(VideoDelivery.id)))


async def make_due(maker):
    async with maker() as session:
        await session.execute(update(VideoDelivery).values(next_attempt_at=utc_now()))
        await session.commit()
