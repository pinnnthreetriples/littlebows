from sqlalchemy import update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.handlers.admin.common import adm
from tests.unit.video_delivery_fakes import deliveries, queued


async def uncertain(maker):
    await queued(maker, count=1)
    async with maker() as db:
        await db.execute(
            update(VideoDelivery).values(status="uncertain", last_error="response lost")
        )
        await db.commit()
    return (await deliveries(maker))[0].id


async def test_admin_confirms_legacy_delivery_resolution(admin, sessionmaker):
    item_id = await uncertain(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🚚 Доставка")
    assert "требуют проверки: 1" in admin.text()
    await admin.press(f"№{item_id}: отправлено")
    assert (await deliveries(sessionmaker))[0].status == "uncertain"
    await admin.press("Подтвердить")
    assert (await deliveries(sessionmaker))[0].status == "sent"


async def test_customer_cannot_resolve_another_customers_delivery(client, sessionmaker):
    item_id = await uncertain(sessionmaker)
    await client.say("/start")
    await client.press_data(adm("video_delivery", "sent", item_id, value="confirm"))
    assert (await deliveries(sessionmaker))[0].status == "uncertain"
