"""The newbie's chests for the owner: the switch and the price in «🍀 Зона удачи», and how the
chests ended in «📊 Статистика → 🎬 Сценарии»."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chests
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import ago, assert_short

OFF, PRICE = "🧰 Сундуки новичка: выкл", "🧰 Открыть все сундуки: ⭐ 120"


async def test_the_owner_switches_the_chests_and_picks_their_price(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert OFF in admin.buttons() and PRICE in admin.buttons()
    assert "🧰 Сундуки новичка (в новой игре)" in admin.text()
    await admin.press(OFF)
    assert "🧰 Сундуки новичка: вкл" in admin.buttons()
    await admin.press(PRICE)
    assert "✅ ⭐ 120" in admin.buttons() and "⭐ 300" in admin.buttons()
    await admin.press("⭐ 150")
    assert "🧰 Открыть все сундуки: ⭐ 150" in admin.buttons()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.settings.get_bool(chests.SWITCH)
        assert await chests.price(uow) == 150


async def _seed(maker: async_sessionmaker) -> None:
    """Five newbies' chests of today: one, one, all (120 ★), sell, still waiting."""
    async with maker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        ends = (("one", 0), ("one", 0), ("all", 120), ("sell", 0), (None, 0))
        for n, (outcome, paid) in enumerate(ends):
            uow.add(User(id=600 + n, first_name="n"))
            play = GamePlay(user_id=600 + n, game_id=game.id, free=True, request_id=f"c{n}")
            uow.add(play)
            await uow.flush()
            uow.add(
                NewbieChest(
                    play_id=play.id,
                    user_id=600 + n,
                    price=120,
                    outcome=outcome,
                    paid=paid,
                    created_at=ago(hours=1),
                )
            )
        await uow.commit()


async def test_the_statistics_show_how_the_chests_ended(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _seed(sessionmaker)
    await admin.say("/admin")
    await admin.press("📊 Статистика")
    await admin.press("🎬 Сценарии")
    assert (
        "🧰 Сундуки новичка 5\n"
        "1️⃣ Выбрали один 2 · ⏳ Время вышло 0\n"
        "🎁 Открыли все 1 · ⭐ 120\n"
        "🔑 Продали за ключ 1 · ⌛ Ждут выбора 1"
    ) in admin.text()
    assert_short(admin)
    await admin.press("Вчера")
    assert "🧰" not in admin.text()  # no chests that day: no block
