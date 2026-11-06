from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter


async def _open_wheel(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎮 Игры")
    await admin.press("⛔ Колесо фортуны")


async def _add_prize(admin: Chatter, videos: str, weight: str) -> None:
    await admin.press("➕ Приз")
    await admin.say(videos)
    await admin.say(weight)


async def _add_tier(admin: Chatter, title: str, price: str) -> None:
    await admin.press("➕ Уровень")
    await admin.say(title)
    await admin.say(price)


async def test_list_shows_every_game_with_stats(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎮 Игры")
    assert "⛔ Колесо фортуны · 0 игр · выручка $0" in admin.buttons()
    assert any(b.startswith("⛔ Кости") for b in admin.buttons())
    assert any(b.startswith("⛔ Сапёр") for b in admin.buttons())


async def test_a_free_prize_alone_does_not_enable_the_game(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    assert "Бесплатный приз: не задан" in admin.text()
    assert "Маржа: $0" in admin.text()
    await admin.press("✅ Включить")
    assert "Нельзя включить" in admin.alerts()[-1]
    await admin.press("🎁 Бесплатный приз")
    await admin.say("0")
    assert "Нужно целое число видео от 1 до 1000" in admin.text()
    await admin.say("3")
    assert "Бесплатный приз: 3 видео" in admin.text()
    await admin.press("✅ Включить")
    assert "добавьте призы" in admin.alerts()[-1]
    await admin.press("Бронза · $1 · 0 призов")
    await _add_prize(admin, "2", "1")
    await admin.press("⬅️ К игре")
    await admin.press("✅ Включить")
    assert "✅ включена" in admin.text()
    async with sessionmaker() as session:
        game = await Uow(session).games.game_by_kind("wheel")
    assert game is not None and game.enabled and game.free_videos == 3
    await admin.press("🚫 Убрать бесплатный приз")
    assert "Бесплатный приз: не задан" in admin.text()


async def test_a_tier_of_empty_prizes_alone_does_not_enable_the_game(admin: Chatter) -> None:
    await _open_wheel(admin)
    await admin.press("Бронза · $1 · 0 призов")
    await _add_prize(admin, "0", "5")
    assert "Пусто · вес 5 · 100.0%" in admin.buttons()
    await admin.press("⬅️ К игре")
    await admin.press("✅ Включить")
    assert "добавьте призы" in admin.alerts()[-1]


async def test_game_with_prized_tier_can_be_enabled(admin: Chatter) -> None:
    await _open_wheel(admin)
    await admin.press("Бронза · $1 · 0 призов")
    await _add_prize(admin, "1", "5")
    await admin.press("⬅️ К игре")
    assert "Бронза · $1 · 1 приз" in admin.buttons()
    await admin.press("✅ Включить")
    assert "✅ включена" in admin.text()


async def test_title_edit(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _open_wheel(admin)
    await admin.press("✏️ Название")
    await admin.say("")
    assert "Попробуйте ещё раз" in admin.text()
    await admin.say("Рулетка")
    assert admin.text().startswith("🎮 Рулетка")
    async with sessionmaker() as session:
        game = await Uow(session).games.game_by_kind("wheel")
    assert game is not None and game.title == "Рулетка"


async def test_add_tier_with_price_and_prizes_show_chances(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await _add_tier(admin, "Платина", "$2,50")
    assert "Платина" in admin.text() and "Ставка: $2.50" in admin.text()
    await _add_prize(admin, "1", "30")
    await _add_prize(admin, "2", "10")
    assert "1 видео · вес 30 · 75.0%" in admin.buttons()
    assert "2 видео · вес 10 · 25.0%" in admin.buttons()
    assert "Средняя цена приза за игру (видео по цене магазина): $1.25" in admin.text()
    assert "в минус" not in admin.text()
    async with sessionmaker() as session:
        tiers = await Uow(session).games.tiers(1)
    assert tiers[-1].title == "Платина" and tiers[-1].price_cents == 250


async def test_minus_tier_is_warned(admin: Chatter) -> None:
    await _open_wheel(admin)
    await admin.press("Бронза · $1 · 0 призов")
    await _add_prize(admin, "3", "1")
    assert "⚠️ Уровень в минус: средняя цена приза $3 ≥ ставки $1" in admin.text()


async def test_invalid_numbers_are_refused(admin: Chatter) -> None:
    await _open_wheel(admin)
    await admin.press("➕ Уровень")
    await admin.say("Тест")
    await admin.say("0")
    assert "не меньше 1 цента" in admin.text()
    await admin.say("3.5")
    await admin.press("➕ Приз")
    await admin.say("много")
    assert "Нужно целое число видео от 0 до 1000" in admin.text()
    await admin.say("1001")
    assert "Нужно целое число видео от 0 до 1000" in admin.text()
    await admin.say("1")
    await admin.say("1.5")
    assert "целое число" in admin.text()
    await admin.say("0")
    assert "целое число" in admin.text()
    await admin.say("7")
    assert "1 видео · вес 7 · 100.0%" in " ".join(admin.buttons())


async def test_edit_weight_and_delete_prize_and_tier(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await admin.press("Бронза · $1 · 0 призов")
    await _add_prize(admin, "1", "30")
    await _add_prize(admin, "2", "10")
    await admin.press("2 видео · вес 10")
    await admin.press("✏️ Вес")
    await admin.say("30")
    assert "50.0%" in admin.text()
    await admin.press("✏️ Видео")
    await admin.say("0")
    assert admin.text().startswith("🎁 Пусто · вес 30 · 50.0%")
    await admin.press("🗑 Удалить приз")
    await admin.press("Да, удалить")
    assert "Пусто" not in " ".join(admin.buttons())
    assert "1 видео · вес 30 · 100.0%" in " ".join(admin.buttons())
    await admin.press("🗑 Удалить уровень")
    await admin.press("Да, удалить")
    assert "Бронза" not in " ".join(admin.buttons())
    async with sessionmaker() as session:
        games = Uow(session).games
        assert [t.title for t in await games.tiers(1)] == ["Серебро", "Золото"]
        assert await games.prizes(1) == []
