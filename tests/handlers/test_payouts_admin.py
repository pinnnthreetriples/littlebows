"""«💸 Выплаты звёзд» in «🍀 Зона удачи»: who waits for the stars, who got them, and «Отправил»."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.room import Payout
from shop_bot.db.models.shop import User
from shop_bot.services.games.pay_out import sent_button
from tests.handlers.harness import USER_ID, Chatter


async def _payout(maker: async_sessionmaker, amount: int, status: str, request_id: str) -> int:
    async with maker() as session:
        if await session.get(User, USER_ID) is None:
            session.add(User(id=USER_ID, first_name="Анна", username="anna"))
        payout = Payout(user_id=USER_ID, amount=amount, status=status, request_id=request_id)
        session.add(payout)
        await session.commit()
        return payout.id


async def _open(admin: Chatter, waiting: int) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    await admin.press(f"💸 Выплаты звёзд: ждут {waiting}")


async def test_the_list_shows_who_waits_and_who_got_it(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await _payout(sessionmaker, 300, "sent", "pay-req-00002")
    await _open(admin, 1)
    assert "⏳ Ждут отправки" in admin.text() and "@anna · ⭐ 120" in admin.text()
    assert "⭐ 300" not in admin.text()
    await admin.press("✅ Отправлены")
    assert "@anna · ⭐ 300" in admin.text() and "⭐ 120" not in admin.text()
    assert not any(b.startswith("✅ Отправил:") for b in admin.buttons())


async def test_a_button_marks_the_payout_sent(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    payout_id = await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await admin.say("/admin")
    await admin.press_data(sent_button(payout_id))  # the button of the owner's message
    assert "Пока никого." in admin.text()
    async with sessionmaker() as session:
        row = await session.scalar(select(Payout))
    assert row is not None and row.status == "sent" and row.sent_at is not None
    await admin.press_data(sent_button(payout_id))  # pressed again: nothing changes
    async with sessionmaker() as session:
        again = await session.scalar(select(Payout))
    assert again is not None and again.sent_at == row.sent_at


async def test_a_player_cannot_press_it(client: Chatter, sessionmaker: async_sessionmaker) -> None:
    payout_id = await _payout(sessionmaker, 120, "new", "pay-req-00001")
    await client.say("/start")
    await client.press_data(sent_button(payout_id))
    async with sessionmaker() as session:
        row = await session.scalar(select(Payout))
    assert row is not None and row.status == "new"
