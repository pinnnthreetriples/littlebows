import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import translate
from tests.handlers.harness import Chatter


@pytest.fixture(autouse=True)
async def _archive(sessionmaker: async_sessionmaker) -> None:
    """Enough videos for every prize to be drawable: the chances then count all the sectors."""
    async with sessionmaker() as session:
        await Uow(session).videos.add_links([f"https://mega.nz/{n}" for n in range(10)])
        await session.commit()


async def _open_games(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🍀 Зона удачи")


async def _open_wheel(admin: Chatter) -> None:
    await _open_games(admin)
    await admin.press("✅ Колесо фортуны")


async def _add_prize(admin: Chatter, videos: str, weight: str) -> None:
    await admin.press("➕ Приз")
    await admin.say(videos)
    await admin.say(weight)


async def _prizes(maker: async_sessionmaker, kind: str = "wheel") -> list:
    async with maker() as session:
        games = Uow(session).games
        game = await games.game_by_kind(kind)
        assert game is not None
        return await games.prizes((await games.main_tier()).id)


async def test_list_shows_every_game_the_price_and_the_reminder(admin: Chatter) -> None:
    await _open_games(admin)
    assert "✅ Колесо фортуны · 0 игр" in admin.buttons()
    assert "✅ Кости · 0 игр" in admin.buttons() and "✅ Сапёр · 0 игр" in admin.buttons()
    assert "⭐ Цена попытки: 25" in admin.buttons()
    assert "💲 Цена попытки: $0.50" in admin.buttons()
    assert "🔔 Напоминание о бесплатной попытке: вкл" in admin.buttons()
    assert "Попытка: ⭐ 25 · $0.50" in admin.text()


async def test_the_price_of_a_try_is_set_in_stars_and_in_dollars(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_games(admin)
    await admin.press("⭐ Цена попытки")
    await admin.say("0")
    assert "Цена в Stars — целое число" in admin.text()
    await admin.say("много")
    assert "Цена в Stars — целое число" in admin.text()
    await admin.say("40")
    assert "⭐ Цена попытки: 40" in admin.buttons()
    await admin.press("💲 Цена попытки")
    await admin.say("0")
    assert "не меньше 1 цента" in admin.text()
    await admin.say("$1,5")
    assert "💲 Цена попытки: $1.50" in admin.buttons()
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("game_try_price_stars") == "40"
        assert await settings.get("game_try_price_cents") == "150"


async def test_the_reminder_is_switched_off_and_on(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_games(admin)
    await admin.press("🔔 Напоминание о бесплатной попытке: вкл")
    assert "🔔 Напоминание о бесплатной попытке: выкл" in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("luck_reminder_enabled") == "0"
    await admin.press("🔔 Напоминание о бесплатной попытке: выкл")
    assert "🔔 Напоминание о бесплатной попытке: вкл" in admin.buttons()


async def test_the_new_game_is_off_until_the_owner_turns_it_on(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_games(admin)
    await admin.press("🆕 Новая игра для всех: выкл")
    assert "🆕 Новая игра для всех: вкл" in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get("new_games_enabled") == "1"


async def test_the_card_shows_the_default_wheel_with_chances(admin: Chatter) -> None:
    await _open_wheel(admin)
    assert admin.text().startswith("🎮 Колесо фортуны — ✅ включена")
    assert [b for b in admin.buttons() if "вес" in b] == [
        "Пусто · вес 50 · 49.0%",
        "1 видео · вес 22 · 21.6%",
        "1 видео · вес 12 · 11.8%",
        "2 видео · вес 6 · 5.9%",
        "2 видео · вес 4 · 3.9%",
        "3 видео · вес 3 · 2.9%",
        "5 видео · вес 2 · 2.0%",
        "10 видео · вес 1 · 1.0%",
        "🎟 Попытка · вес 1 · 1.0%",  # the try prizes the newbies' scenarios play
        "🎟 Попыток: 3 · вес 1 · 1.0%",
    ]
    assert "В среднем за попытку: 0.81 видео (по цене «🎬 Купить видео» — $0.81)" in admin.text()
    assert "Выигранных попыток за попытку: 0.04." in admin.text()


async def test_a_game_without_prizes_cannot_be_enabled(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        wheel.enabled = False
        for prize in await _prizes(sessionmaker):
            await uow.games.delete_prize(prize.id)
        await uow.commit()
    await _open_games(admin)
    await admin.press("⛔ Колесо фортуны")
    await admin.press("✅ Включить")
    assert "добавьте хотя бы один приз" in admin.alerts()[-1]
    await _add_prize(admin, "0", "5")  # an empty prize alone is nothing to win
    await admin.press("✅ Включить")
    assert "добавьте хотя бы один приз" in admin.alerts()[-1]
    await _add_prize(admin, "2", "5")
    assert "2 видео · вес 5 · 50.0%" in admin.buttons()
    await admin.press("✅ Включить")
    assert "✅ включена" in admin.text()
    await admin.press("⛔ Выключить")
    assert "⛔ выключена" in admin.text()


async def test_title_edit(admin: Chatter, sessionmaker: async_sessionmaker) -> None:
    await _open_wheel(admin)
    await admin.press("✏️ Название игры")
    await admin.say("")
    assert "Попробуйте ещё раз" in admin.text()
    await admin.say("Рулетка")
    assert admin.text().startswith("🎮 Рулетка")
    async with sessionmaker() as session:
        game = await Uow(session).games.game_by_kind("wheel")
    assert game is not None and game.title == "Рулетка"


async def test_a_new_prize_shows_its_chance(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await _add_prize(admin, "3", "10")  # a second «3 видео»: the wheel has its 8 kinds already
    assert "3 видео · вес 10 · 8.9%" in admin.buttons()  # 10 of 112
    assert [(p.videos_count, p.weight) for p in await _prizes(sessionmaker)][-1] == (3, 10)


async def test_a_prize_can_be_a_try_and_switched_between_kinds(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await _add_prize(admin, "попытка", "10")
    assert "🎟 Попытка · вес 10 · 8.9%" in admin.buttons()
    assert [(p.videos_count, p.tries_count) for p in await _prizes(sessionmaker)][-1] == (0, 1)
    await admin.press("🎟 Попытка · вес 10 · 8.9%")
    assert admin.text().startswith("🎁 🎟 Попытка · вес 10")
    await admin.press("✏️ Приз")
    await admin.say("3")  # videos instead of the try
    assert [(p.videos_count, p.tries_count) for p in await _prizes(sessionmaker)][-1] == (3, 0)
    await admin.press("✏️ Приз")
    await admin.say("попытка")
    assert [(p.videos_count, p.tries_count) for p in await _prizes(sessionmaker)][-1] == (0, 1)


async def test_invalid_numbers_are_refused(admin: Chatter) -> None:
    await _open_wheel(admin)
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
    assert "1 видео · вес 7 · 6.4%" in admin.buttons()


async def test_edit_videos_weight_and_delete_a_prize(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await admin.press("2 видео · вес 6")
    await admin.press("✏️ Вес")
    await admin.say("94")
    assert admin.text().startswith("🎁 2 видео · вес 94 · 49.5%")  # 94 of 190
    await admin.press("✏️ Приз")
    await admin.say("0")
    assert admin.text().startswith("🎁 Пусто · вес 94 · 49.5%")
    await admin.press("🗑 Удалить приз")
    assert admin.text() == "Удалить приз?"
    await admin.press("Да, удалить")
    assert len(await _prizes(sessionmaker)) == 9
    assert "Пусто · вес 94" not in " ".join(admin.buttons())
    assert "Пусто · вес 50 · 49.0%" not in admin.buttons()  # the chances moved


async def _ten(maker: async_sessionmaker):
    return next(p for p in await _prizes(maker) if p.videos_count == 10)


async def test_a_prize_name_is_translated_by_itself_and_can_be_taken_back(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    await admin.press("10 видео · вес 1")
    await admin.press("✏️ Название")
    await admin.say("Джекпот")
    assert "Своё название: Джекпот" in admin.text()
    assert admin.text().startswith("🎁 Джекпот (10 видео) · вес 1")
    await translate.drain()
    ten = await _ten(sessionmaker)
    assert ten.title == "Джекпот" and ten.titles["de"] == "de: Джекпот"
    assert set(ten.titles) == {"en", "de", "fr", "es", "it", "pt", "pl", "nl", "uk", "tr", "ar"}
    await admin.press("✏️ Название")
    await admin.say("-")
    await translate.drain()
    ten = await _ten(sessionmaker)
    assert (ten.title, ten.titles) == (None, {})
    await admin.press("✏️ Название")
    await admin.say("x" * 65)
    assert "от 1 до 64" in admin.text()


async def test_a_wheel_keeps_two_sectors_and_an_enabled_game_a_prize_with_videos(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        for prize in await _prizes(sessionmaker):
            if prize.videos_count not in (5, 10):
                await uow.games.delete_prize(prize.id)
        await uow.commit()
    await _open_wheel(admin)
    await admin.press("5 видео · вес 2")
    await admin.press("🗑 Удалить приз")
    await admin.press("Да, удалить")
    assert "не меньше 2 призов" in admin.alerts()[-1]
    assert len(await _prizes(sessionmaker)) == 2
    await admin.press("Нет")
    await admin.press("✏️ Приз")
    await admin.say("0")
    await admin.press("⬅️ К игре")
    await admin.press("10 видео · вес 1")
    await admin.press("✏️ Приз")
    await admin.say("0")
    assert "должен остаться приз с видео" in admin.text()


async def _add_try_prize(maker: async_sessionmaker, weight: int, tries: int = 1) -> None:
    async with maker() as session:
        games = Uow(session).games
        game = await games.game_by_kind("wheel")
        assert game is not None
        await games.add_prize((await games.main_tier()).id, 0, weight, tries_count=tries)
        await session.commit()


async def test_the_card_counts_the_chain_of_won_tries(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:  # without the default try prizes of the scenarios
        uow = Uow(session)
        for prize in await _prizes(sessionmaker):
            if prize.tries_count:
                await uow.games.delete_prize(prize.id)
        await uow.commit()
    await _add_try_prize(sessionmaker, 100)  # half the weight: a try wins 0.5 tries
    await _open_wheel(admin)
    text = admin.text()
    assert "Игр: 0 — бесплатных: 0, за выигранные и подаренные попытки: 0, за купленные: 0." in text
    assert "Выигранных попыток за попытку: 0.50." in text
    assert "бесплатная попытка даёт в среднем 0.83 видео ($0.83)" in text


async def test_the_card_warns_when_won_tries_never_run_out(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _add_try_prize(sessionmaker, 100, tries=2)  # a try wins 1 try on average
    await _open_wheel(admin)
    assert "цепочка выигранных попыток не кончается" in admin.text()
