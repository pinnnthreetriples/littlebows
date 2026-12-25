"""The newbie's chests for the owner: the price in «🍀 Зона удачи» (no switch: always on), and how the
chests ended in «📊 Статистика → 🎬 Сценарии»."""

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.scenarios import NewbieChest
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from shop_bot.services.games import chests
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import ago, assert_short

PRICE = "🧰 Видео в сундуке: 🎟 3"


async def test_the_owner_picks_the_chests_price_and_has_no_switch_for_them(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")
    assert PRICE in admin.buttons()
    assert not any(b.startswith("🧰 Сундуки за 1 видео") for b in admin.buttons())
    assert "🧰 Сундуки (в новой игре): выигрыш 1 видео всегда" in admin.text()
    await admin.press(PRICE)
    assert "✅ 🎟 3" in admin.buttons() and "🎟 10" in admin.buttons()
    await admin.press("🎟 4")
    assert "🧰 Видео в сундуке: 🎟 4" in admin.buttons()
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await chests.price(uow) == 8  # the two others of the three


async def _seed(maker: async_sessionmaker) -> None:
    """Six newbies' chests of today: one, one, all (6 tries), all (120 ★, as it once cost), sell, still waiting."""
    async with maker() as session:
        uow = Uow(session)
        game = await uow.games.game_by_kind("wheel")
        assert game is not None
        ends = (
            ("one", 0, 0),
            ("one", 0, 0),
            ("all", 0, 6),
            ("all", 120, 0),
            ("sell", 0, 0),
            (None, 0, 0),
        )
        for n, (outcome, paid, tries) in enumerate(ends):
            uow.add(User(id=600 + n, first_name="n"))
            play = GamePlay(user_id=600 + n, game_id=game.id, free=True, request_id=f"c{n}")
            uow.add(play)
            await uow.flush()
            uow.add(
                NewbieChest(
                    play_id=play.id,
                    user_id=600 + n,
                    outcome=outcome,
                    paid=paid,
                    paid_tries=tries,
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
        "🧰 Сундуки 6\n"
        "1️⃣ Выбрали один 2 · ⏳ Время вышло 0\n"
        "🎁 Открыли все 2 · ⭐ 120 · 🎟 6\n"
        "🔑 Продали за ключ 1 · ⌛ Ждут выбора 1"
    ) in admin.text()
    assert_short(admin)
    await admin.press("Вчера")
    assert "🧰" not in admin.text()  # no chests that day: no block
