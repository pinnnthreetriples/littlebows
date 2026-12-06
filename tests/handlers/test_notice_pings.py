"""«🔔 Автоуведомления»: the newbie's timed messages, a line each with what was sent and what did
not reach, and a switch each."""

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.newbie_pings import NewbiePing
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.newbie_pings import switch_key
from tests.handlers.harness import Chatter

BLOCK = """⏱ Сообщения новичкам
✅ Скидка: не открыл Зону удачи · отправлено 2 · не доставлено 1
✅ Бесплатная попытка ждёт · отправлено 0 · не доставлено 0
✅ Скидка: открыл, но не крутил · отправлено 0 · не доставлено 0
✅ Осталась попытка · отправлено 0 · не доставлено 0
✅ Скидка сгорит через 3 часа · отправлено 0 · не доставлено 0"""


async def _sent(maker: async_sessionmaker) -> None:
    now = datetime.now(UTC).replace(tzinfo=None)
    async with maker() as session:
        for uid, status in ((801, "done"), (802, "done"), (803, "failed"), (804, "skipped")):
            session.add(User(id=uid, first_name="n"))
            await session.flush()
            session.add(NewbiePing(user_id=uid, kind="no_luck", status=status, sent_at=now))
        await session.commit()


async def test_each_message_has_its_line_and_its_switch(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _sent(sessionmaker)
    await admin.say("/admin")
    await admin.press("📣 Рассылка")
    await admin.press("🔔 Автоуведомления")
    assert BLOCK in admin.text()
    await admin.press("⏸ Выключить: Осталась попытка")
    assert "⏸ Осталась попытка · отправлено 0" in admin.text()
    assert "▶️ Включить: Осталась попытка" in admin.buttons()
    async with sessionmaker() as session:
        assert not await Uow(session).settings.get_bool(switch_key("left_try"))
    await admin.press("▶️ Включить: Осталась попытка")
    assert "✅ Осталась попытка" in admin.text()
