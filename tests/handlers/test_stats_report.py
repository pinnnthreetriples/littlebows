"""«📊 Статистика → 🎮 Игры → 📈 Отчёт по игре»: a game's fact and plan in words."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.play_stats import GameKey, RoomStat
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.lifetime import utc_now
from tests.handlers.harness import Chatter
from tests.play_stats_setup import add_play, pool

ROOM = {
    "sectors": [[1, 100, 3], [2, 500, 1]],
    "settings": {"room_top_deposit": "1", "room_free_cap": "200"},
}


async def _seed(maker: async_sessionmaker) -> None:
    """Four bought plays for 200 stars with one video, sold for a key that won 100 stars."""
    at = utc_now() - timedelta(hours=2)
    async with maker() as session:
        uow = Uow(session)
        uow.add(User(id=1, first_name="Анна"))
        await uow.flush()
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        config = await uow.play_stats.config("pool", "a", pool())
        first = await add_play(uow, game.id, 1, at, config, won=True, cost=50, sold=1, late=False)
        for n in range(1, 4):
            await add_play(uow, game.id, 1, at + timedelta(minutes=n), config, cost=50)
        spin = RoomSpin(user_id=1, request_id="s", prize_id=1, stars=100, created_at=at)
        uow.add(spin)
        await uow.flush()
        room = await uow.play_stats.config("room", "b", ROOM)
        uow.add(RoomStat(spin_id=spin.id, config_id=room, limited=False))
        uow.add(GameKey(user_id=1, play_id=first.id, spin_id=spin.id))
        await uow.commit()


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎮 Игры")
    await admin.press("📈 Отчёт по игре")


async def test_the_wheel_and_the_room_in_words(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    await _open(admin)
    text = admin.text()
    assert "Игр: 4, игроков: 1" in text and "• Купленные: 4, с призом 25,0%" in text
    assert "Заплачено 200 ⭐, выиграно на 100 ⭐" in text
    assert "Факт: 50,0%, план: 50,0%." in text
    assert "забрали 0, продали за ключ 1" in text
    await admin.press("Секретное колесо")
    text = admin.text()
    assert "Прокруток: 1, игроков: 1" in text and "Факт: 100,0 ⭐, план: 200,0 ⭐." in text
    assert "• 500 ⭐: 0 (план 0,2)" in text
    assert "• Колесо удачи, купленные: ключей 1, выиграно 100 ⭐" in text


async def test_nothing_yet_and_another_period(admin: Chatter) -> None:
    await _open(admin)
    assert "Игр пока не было." in admin.text()
    await admin.press("Сапёр")
    await admin.press("30 дней")
    assert "✅ Сапёр" in admin.buttons() and "✅ 30 дней" in admin.buttons()
    assert "Сапёр за 30 дней" in admin.text()
