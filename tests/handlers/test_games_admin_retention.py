"""«🍀 Зона удачи» of the bot's admin: the reminder's hour, the streak's switch and its numbers."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.test_games_admin import _open_games


async def test_the_reminder_hour_is_set_from_0_to_23(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_games(admin)
    assert "с 11:00 по Москве" in admin.text()
    await admin.press("🕚 Время напоминания: с 11:00")
    assert "от 0 до 23" in admin.text()
    await admin.say("24")
    assert "от 0 до 23" in admin.text()
    await admin.say("9")
    assert "🕚 Время напоминания: с 9:00" in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get_int("luck_reminder_hour") == 9


async def test_the_streak_is_switched_and_counted(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    now = datetime.now(UTC)
    shop_today = now.astimezone(ZoneInfo("Europe/Moscow")).date()  # the shop's default zone
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        session.add(User(id=7))
        await session.flush()
        for n in range(3):  # today and the two days before: a streak of 3
            day = (shop_today - timedelta(days=n)).isoformat()
            session.add(
                GamePlay(
                    user_id=7,
                    game_id=wheel.id,
                    free=True,
                    day=day,
                    request_id=f"s{n}",
                    streak_tries=1 if n == 0 else 0,
                    created_at=now.replace(tzinfo=None) - timedelta(days=n),
                )
            )
        await uow.commit()
    await _open_games(admin)
    assert "Серия от 3 дней сейчас у игроков: 1; попыток за серии за 7 дней: 1." in admin.text()
    await admin.press("🔥 Попытка за дни подряд: вкл")
    assert "🔥 Попытка за дни подряд: выкл" in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get_bool("game_streak_bonus_enabled") is False
