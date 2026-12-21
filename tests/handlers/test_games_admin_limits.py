"""«🍀 Зона удачи» of the bot's admin: the hidden limits, their week and the weights for bought tries."""

from datetime import UTC, datetime, timedelta

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import GamePlay
from shop_bot.db.models.shop import User
from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter
from tests.handlers.test_games_admin import _archive, _open_games, _open_wheel, _prizes

__all__ = ["_archive"]  # the archive fixture of the games' admin tests, used here too


async def _plays(maker: async_sessionmaker) -> None:
    """Player 7 won 2 videos free and 1 bought; player 8 won 1 with a won try, then got capped."""
    now = datetime.now(UTC).replace(tzinfo=None)
    rows = [
        (7, 2, "free", ""),
        (7, 1, "bought", ""),
        (8, 1, "bonus", ""),
        (8, 0, "bonus", "video_week"),
        (8, 5, "free", ""),  # long ago: out of the week
    ]
    async with maker() as session:
        uow = Uow(session)
        wheel = await uow.games.game_by_kind("wheel")
        assert wheel is not None
        session.add_all([User(id=7), User(id=8)])
        await session.flush()
        for n, (user, videos, source, capped) in enumerate(rows):
            at = now - timedelta(days=30 if n == 4 else 0, minutes=1)
            session.add(
                GamePlay(
                    user_id=user,
                    game_id=wheel.id,
                    videos_count=videos,
                    free=source == "free",
                    source=source,
                    request_id=f"p{n}",
                    capped=capped,
                    created_at=at,
                )
            )
        await uow.commit()


async def _old_caps(sessionmaker: async_sessionmaker) -> None:
    """The caps of before 2026-12-21 (1 video a week, a budget of 20): the budget line shows."""
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("game_week_video_cap", "1")
        await uow.settings.set("game_week_video_budget", "20")
        await uow.commit()


async def test_the_limits_and_their_week_are_on_the_luck_zone(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _plays(sessionmaker)
    await _old_caps(sessionmaker)
    await _open_games(admin)
    buttons, text = admin.buttons(), admin.text()
    assert "🎬 Видео в неделю на игрока: 1" in buttons
    assert "🎟 Выигранных попыток в день: 3" in buttons
    assert "📦 Бюджет видео в неделю: 20" in buttons
    assert "За 7 дней выдано видео — за бесплатные: 2, за выигранные: 1, за купленные: 1." in text
    assert "Игр, где сработал лимит: 1." in text
    assert "1. 7 — 3 (2)" in text and "2. 8 — 1 (1)" in text
    assert "Бюджет недели: " in text and " / 20, доступно на сегодня: " in text
    assert "его доля уходит призу «Пусто»" in text


async def test_the_card_says_its_averages_are_before_the_limits_and_shows_the_real_week(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open_wheel(admin)
    assert "без учёта скрытых лимитов" in admin.text()
    assert "За 7 дней бесплатных и выигранных игр не было." in admin.text()
    await _plays(sessionmaker)
    await admin.press("⬅️ К зоне удачи")
    await _open_wheel(admin)
    text = admin.text()
    # 2 free videos and 1 + 0 won ones in 3 plays; the bought one and the old one do not count
    assert "1.00 видео за бесплатную или выигранную игру (3 видео за 3 игр)" in text


async def test_a_limit_is_set_and_0_turns_it_off(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _old_caps(sessionmaker)
    await _open_games(admin)
    await admin.press("📦 Бюджет видео в неделю: 20")
    assert "0 — без лимита" in admin.text()
    assert "в воскресенье — весь" in admin.text()
    await admin.say("много")
    assert "Нужно целое число от 0" in admin.text()
    await admin.say("0")
    assert "📦 Бюджет видео в неделю: без лимита" in admin.buttons()
    assert "Бюджет недели: 0." in admin.text()
    await admin.press("🎬 Видео в неделю на игрока: 1")
    await admin.say("2")
    assert "🎬 Видео в неделю на игрока: 2" in admin.buttons()
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("game_week_video_budget") == "0"
        assert await settings.get("game_week_video_cap") == "2"


async def test_a_prize_gets_its_own_weight_for_bought_tries(admin: Chatter) -> None:
    await _open_wheel(admin)
    assert "За купленную попытку (по весам для купленных): 0.07 видео ($0.07)." in admin.text()
    await admin.press("1 видео · вес 22 · 21.6%")
    assert "Вес для купленных попыток: 10" in admin.text()
    await admin.press("✏️ Вес для купленных")
    await admin.say("1001")
    assert "от 0 до 1000" in admin.text()
    await admin.say("500")
    assert "Вес для купленных попыток: 500" in admin.text()
    await admin.press("✏️ Вес для купленных")
    await admin.say("0")
    assert "Вес для купленных попыток: 0 (с купленной попыткой не выпадает)" in admin.text()


def _empty(prizes: list) -> list[tuple[int, int, int]]:
    return [(p.id, p.weight, p.paid_weight) for p in prizes if not p.videos_count + p.tries_count]


async def test_the_empty_prize_stays_in_an_enabled_game(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    before = await _prizes(sessionmaker)
    await _open_wheel(admin)
    await admin.press("Пусто · вес 50 · 49.0%")
    await admin.press("🗑 Удалить приз")
    await admin.press("Да, удалить")
    assert "пустой приз" in admin.alerts()[-1]
    after = await _prizes(sessionmaker)  # refused: the prize is still there
    assert [p.id for p in after] == [p.id for p in before] and _empty(after)


async def test_the_last_empty_prize_does_not_turn_into_videos(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    empty = _empty(await _prizes(sessionmaker))
    assert len(empty) == 1
    await _open_wheel(admin)
    await admin.press("Пусто · вес 50 · 49.0%")
    await admin.press("✏️ Приз")
    await admin.say("3")
    assert "пустой приз" in admin.text()
    assert _empty(await _prizes(sessionmaker)) == empty  # refused: still empty
    await admin.say("попытка")
    assert "пустой приз" in admin.text()
    assert _empty(await _prizes(sessionmaker)) == empty
