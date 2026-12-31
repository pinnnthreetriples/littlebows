from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import ENABLED
from tests.unit.starter_fakes import BUYER, ORDINARY, STARTER, buy, setup


async def delete(admin, links):
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📦 Архив")
    await admin.press("➖ Удалить")
    await admin.say("\n".join(links))


async def test_delete_warns_about_enabled_offer_and_preserves_the_entire_batch(admin, sessionmaker):
    await setup(sessionmaker)
    await delete(admin, [STARTER[0], ORDINARY[0]])
    assert "Удаление отменено целиком" in admin.text()
    assert "Во включённой подборке: 1" in admin.text()
    assert "«Видео › Новичкам»" in admin.text()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert all(v.active for v in await uow.video_starter.resolve([STARTER[0], ORDINARY[0]]))
        assert await uow.videos.count() == 8
    # The rejected batch keeps input open and releases its lock before replying.
    await admin.say(ORDINARY[0])
    assert "Удалено: 1 из 1, в архиве 7" in admin.text()


async def test_disabled_offer_explains_frozen_customer_plan_and_keeps_delivery_working(
    admin, fixed_starter_draw, sessionmaker
):
    await setup(sessionmaker)
    await buy(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set(ENABLED, "0")
        await uow.commit()
    await delete(admin, STARTER[1:2])
    assert "Во включённой подборке: 0" in admin.text()
    assert "Покупателей с незавершёнными подборками: 1" in admin.text()
    assert "Дождитесь завершения личных подборок" in admin.text()
    assert await buy(sessionmaker, user_id=BUYER) == STARTER[1:2]
