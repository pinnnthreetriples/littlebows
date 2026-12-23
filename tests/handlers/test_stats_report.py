"""«📊 Статистика → 🎮 Игры → 📈 Отчёт по игре»: a game's fact and plan in words."""

from datetime import timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.invoices import Invoice
from shop_bot.db.models.play_stats import GameKey, GameRefusal, RoomStat
from shop_bot.db.models.room import RoomSpin
from shop_bot.db.models.shop import User
from shop_bot.db.models.shop_log import ShopLog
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


async def test_a_key_given_for_days_in_a_row_is_told_apart(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.wallet.add_keys(1, 1)  # as the daily streak gives it: no video was sold for it
        config = await uow.play_stats.config("room", "b", ROOM)
        for request, stars in (("gift", 500), ("old", 100)):
            spin = RoomSpin(user_id=1, request_id=request, prize_id=1, stars=stars)
            spin.created_at = utc_now() - timedelta(hours=1)
            uow.add(spin)
            await uow.flush()
            uow.add(RoomStat(spin_id=spin.id, config_id=config, limited=False))
            if request == "gift":
                assert await uow.wallet.take_key(1)
                await uow.play_stats.spend_key(1, spin.id)
        await uow.commit()
    await _open(admin)
    await admin.press("Секретное колесо")
    text = admin.text()
    assert "• подарок за дни подряд: ключей 1, выиграно 500 ⭐" in text
    assert "• старые ключи: ключей 1, выиграно 100 ⭐" in text


async def test_nothing_yet_and_another_period(admin: Chatter) -> None:
    await _open(admin)
    assert "Игр пока не было." in admin.text()
    await admin.press("Сапёр")
    await admin.press("30 дней")
    assert "✅ Сапёр" in admin.buttons() and "✅ 30 дней" in admin.buttons()
    assert "Сапёр за 30 дней" in admin.text()


async def test_the_purchases_the_players_and_the_edits(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        uow.add(User(id=1, first_name="Анна"))
        invoice = Invoice(user_id=1, kind="game_stars", method="stars", cents=0, stars=100)
        invoice.origin, invoice.status = "sapper", "paid"
        uow.add(invoice)
        uow.add(ShopLog(user_id=1, kind="tries", value=5, data={}))
        uow.add(GameRefusal(user_id=1, game="withdraw", reason="below_min"))
        await uow.settings.set("game_try_price_stars", "30")
        await uow.wallet.set_sectors([(100, 1)])
        await uow.commit()
    await _open(admin)
    await admin.press("Покупки и игроки")
    text = admin.text()
    assert "• «Сапёр»: счетов 1, оплачено 1 (100,0%), 100 ⭐" in text
    assert "Подарено попыток: 5 (подарков 1)." in text
    assert "Отказы в выводе звёзд: меньше минимума 1." in text
    assert "цена попытки, ⭐: 25 → 30" in text and "секретное колесо: новые сектора" in text
