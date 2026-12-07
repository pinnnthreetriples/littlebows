"""«📦 Заказ» opened from «Требуют проверки»: the admin settles the stuck videos right there."""

from datetime import timedelta

from sqlalchemy import update

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.handlers.admin.common import adm
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.unit.stars_fakes import OWNER
from tests.unit.video_delivery_fakes import deliveries, queued

PARENT = "delivery_list|uncertain"


async def stuck(maker, **values):
    _, order_id = await queued(maker, count=2)
    async with maker() as db:
        await db.execute(update(VideoDelivery).values(last_error="response lost", **values))
        await db.commit()
    return order_id


async def statuses(maker):
    return [row.status for row in await deliveries(maker)]


async def test_videos_on_check_are_marked_delivered_from_the_order(admin, sessionmaker):
    order_id = await stuck(sessionmaker, status="uncertain")
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, PARENT))
    await admin.press("✅ Дошло · 2")
    assert await statuses(sessionmaker) == ["uncertain", "uncertain"]  # asked first
    await admin.press("Подтвердить")
    assert await statuses(sessionmaker) == ["sent", "sent"]
    assert "✅ Дошло · 2" not in admin.buttons() and f"Заказ №{order_id}" in admin.text()


async def test_videos_on_check_are_sent_again_from_the_order(admin, sessionmaker):
    order_id = await stuck(sessionmaker, status="uncertain")
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, PARENT))
    await admin.press("🔁 Повторить · 2")
    await admin.press("Отмена")
    assert await statuses(sessionmaker) == ["uncertain", "uncertain"]
    await admin.press("🔁 Повторить · 2")
    await admin.press("Подтвердить")
    assert await statuses(sessionmaker) == ["pending", "pending"]


async def test_send_now_skips_the_wait_and_takes_the_buyer_for_back(admin, sessionmaker):
    later = utc_now() + timedelta(hours=1)
    order_id = await stuck(sessionmaker, next_attempt_at=later)
    async with sessionmaker() as db:
        await Uow(db).users.mark_blocked([OWNER])
        await db.commit()
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, PARENT))
    await admin.press("▶️ Отправить сейчас")
    assert all(row.next_attempt_at <= utc_now() for row in await deliveries(sessionmaker))
    async with sessionmaker() as db:
        assert not (await Uow(db).users.get(OWNER)).blocked


async def test_healthy_order_has_no_delivery_buttons(admin, sessionmaker):
    _, order_id = await queued(sessionmaker, count=1)
    await admin.say("/admin")
    await admin.press_data(adm("order", "card", order_id, 1, PARENT))
    assert admin.buttons() == ["⬅️ Назад", "🏠 Админка"]


async def test_customer_cannot_settle_deliveries(client, sessionmaker):
    order_id = await stuck(sessionmaker, status="uncertain")
    await client.say("/start")
    await client.press_data(adm("order", "sent_ok", order_id, 1, PARENT))
    assert await statuses(sessionmaker) == ["uncertain", "uncertain"]


async def test_delivery_panel_opens_the_order_of_a_failing_video(admin, sessionmaker):
    order_id = await stuck(sessionmaker)
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🚚 Доставка")
    await admin.press(f"📦 Заказ №{order_id}")
    assert "▶️ Отправить сейчас" in admin.buttons()
