"""«🧾 Покупатели» and «⚠️ К возврату»: who bought, the payments that gave no copy, and the main
admin marking one handled (the reminders stop)."""

from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.premium import PremiumPurchase
from shop_bot.handlers.admin.premium_offer_card import premium_cb
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from shop_bot.services.premium_alerts import announce
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.premium.helpers import open_card, open_offers, owed_copy
from tests.unit.premium_shop import hold, invoice, offer, pay
from tests.unit.stars_fakes import CONFIG, recording_bot, sent

LOSER, WINNER = 811, 812
CARD = "✅ Эксклюзив 1"


async def _status(maker: async_sessionmaker, purchase_id: int) -> str:
    async with maker() as session:
        row = await session.get(PremiumPurchase, purchase_id)
        assert row is not None
        return row.status


async def test_the_buyers_of_an_offer_are_listed_with_what_they_paid(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=3)
    stars = await invoice(sessionmaker, LOSER, offer_id)
    crypto = await invoice(sessionmaker, WINNER, offer_id, method="cryptobot", cents=250)
    for number in (stars, crypto):
        assert await hold(sessionmaker, number) is None
        assert await pay(sessionmaker, number) is not None
    await open_card(admin, CARD)
    assert "🧾 Покупатели (2)" in admin.buttons()
    await admin.press("🧾 Покупатели")
    text = admin.text()
    assert "проданных копий 2" in text
    assert "⭐ 160 Stars" in text and "$2.50 CryptoBot" in text
    assert "Buyer 811" in text or "id 811" in text
    await admin.press("⬅️ К выпуску")
    assert "💎 Эксклюзив 1" in admin.text()


async def test_an_owed_copy_is_listed_and_the_main_admin_marks_it_handled(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    purchase_id = await owed_copy(sessionmaker, offer_id, LOSER, WINNER)
    await open_offers(admin)
    assert "⚠️ К возврату (1)" in admin.buttons()
    await admin.press("⚠️ К возврату")
    assert "оплачено, но видео не выдано" in admin.text()
    assert "«Эксклюзив 1»" in admin.text() and "$2.50 CryptoBot" in admin.text()
    assert "✅ Обработано: Buyer 811 · $2.50 CryptoBot" in admin.buttons()
    await admin.press("✅ Обработано")
    assert "Ничего не ждёт возврата." in admin.text()
    assert "возврат обработан" in admin.alerts()[-1]
    assert await _status(sessionmaker, purchase_id) == "refunded"
    await admin.press_data(premium_cb("handled", purchase_id))  # the same button once more
    assert "уже обработана" in admin.alerts()[-1]


async def test_the_reminders_stop_once_the_copy_is_marked_handled(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    purchase_id = await owed_copy(sessionmaker, offer_id, LOSER, WINNER)
    bot = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), bot, CONFIG)
    assert any("Нужен возврат" in text for text in sent(bot, ADMIN_ID))
    async with sessionmaker() as session:
        await session.execute(
            update(PremiumPurchase).values(alerted_at=utc_now() - timedelta(days=2))
        )
        await session.commit()
    await open_card(admin, CARD)
    await admin.press("⚠️ К возврату")
    await admin.press("✅ Обработано")
    reminders = recording_bot()
    async with sessionmaker() as session:
        await announce(Uow(session), reminders, CONFIG)
    assert not any("Нужен возврат" in text for text in sent(reminders, ADMIN_ID))
    assert await _status(sessionmaker, purchase_id) == "refunded"


async def test_another_admin_sees_the_owed_copies_but_cannot_mark_them(
    other_admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    offer_id = await offer(sessionmaker, number=1, stock=1)
    purchase_id = await owed_copy(sessionmaker, offer_id, LOSER, WINNER)
    await open_offers(other_admin)
    await other_admin.press("⚠️ К возврату")
    assert "Buyer 811" in other_admin.text() and "Обработано" not in "".join(other_admin.buttons())
    await other_admin.press_data(premium_cb("handled", purchase_id))
    assert "только главный админ" in other_admin.alerts()[-1]
    async with sessionmaker() as session:
        row = (
            await session.scalars(select(PremiumPurchase).where(PremiumPurchase.id == purchase_id))
        ).one()
        assert row.status == "refund_due"
