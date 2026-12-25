"""«🍀 Зона удачи» and its plays list, the prize and the title input called straight."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import game_inputs, game_prizes, games, stats_games
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services.errors import Notice
from shop_bot.services.render import Rendered
from tests.handlers.direct_ctx import direct, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN
from tests.handlers.test_games_admin import _archive
from tests.handlers.test_games_admin_limits import _plays

__all__ = ["_archive"]  # the archive fixture of the games' admin tests, used here too


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID,), webapp_url="https://games.test")


def _games(action: str, item_id: int = 0, value: str = "") -> AdmCb:
    return AdmCb(section="games", action=action, item_id=item_id, value=value)


def _labels(screen: Rendered) -> list[str]:
    return [b.text for row in screen.rows for b in row]


async def test_the_luck_zone_lists_the_games_the_settings_and_the_check_button(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _plays(sessionmaker)
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await games.games_section(ctx, _games("list"))
    labels = _labels(screen)
    assert "✅ Колесо удачи · 5 игр" in labels
    assert "🕚 Время напоминания: с 11:00" in labels
    assert "🎮 Открыть игру (проверка)" in labels
    assert any(b.startswith("🧰 Видео в сундуке: 🎟") for b in labels)
    assert "🎬 Видео в неделю на игрока: 3" in labels
    assert "Серия от" in screen.text and "💸 Выплаты звёзд: ждут 0" in labels


async def test_the_switches_and_the_questions_of_the_luck_zone(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        screen = await games.games_section(ctx, _games("new_game"))
        assert "🎡 Игра для всех: вкл" in _labels(screen)
        screen = await games.games_section(ctx, _games("streak"))
        assert "🔥 Подарки за дни подряд: выкл" in _labels(screen)
        for action, word in (
            ("price_stars", "Цена одной попытки в Stars"),
            ("remind_hour", "С какого часа"),
        ):
            asked = await games.games_section(ctx, _games(action))
            assert word in asked.text
        peek = await games.games_section(ctx, _games("peek"))
        assert any(b.startswith("🎞 Предпоказ видео:") for b in _labels(peek))
        price = await games.games_section(ctx, _games("chests_price"))
        assert price.text.startswith("🧰 Сколько попыток стоит одно видео")


async def test_the_card_of_a_game_shows_what_it_really_gave(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _plays(sessionmaker)
    async with direct(sessionmaker, config, bot) as ctx:
        wheel = await ctx.uow.games.game_by_kind("wheel")
        assert wheel is not None
        screen = await games.games_section(ctx, _games("item", wheel.id))
        assert "На деле за 7 дней" in screen.text
        assert "⬅️ К зоне удачи" in _labels(screen)
        assert any("вес" in b for b in _labels(screen))
        toggled = await games.games_section(ctx, _games("toggle", wheel.id))
        assert toggled.toast == "Игра выключена"
        asked = await games.games_section(ctx, _games("title", wheel.id))
        assert asked.text.startswith("Название игры. Сейчас: Колесо удачи")
        new_prize = await games.games_section(ctx, _games("padd", wheel.id))
        assert "Новый приз" in new_prize.text


async def test_a_game_without_plays_says_so(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        wheel = await ctx.uow.games.game_by_kind("wheel")
        assert wheel is not None
        screen = await games.games_section(ctx, _games("item", wheel.id))
    assert "За 7 дней бесплатных и выигранных игр не было." in screen.text


async def test_the_title_typed_by_the_admin_goes_to_the_card(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        wheel = await ctx.uow.games.game_by_kind("wheel")
        assert wheel is not None
        await game_inputs.on_game_title(typed(bot, "Фортуна"), ctx, {"game_id": wheel.id})
        assert wheel.title == "Фортуна"


async def test_a_prize_is_deleted_after_the_question_and_a_missing_one_is_refused(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        tier = await ctx.uow.games.main_tier()
        prize = await ctx.uow.games.add_prize(tier.id, 2, 1)  # one more than the least allowed
        await ctx.uow.flush()
        data = AdmCb(section="gprize", action="del", item_id=prize.id)
        assert (await game_prizes.prize_section(ctx, data)).text == "Удалить приз?"
        done = await game_prizes.prize_section(
            ctx, AdmCb(section="gprize", action="delok", item_id=prize.id)
        )
        assert done.toast == "Приз удалён"
        assert await ctx.uow.games.prize(prize.id) is None
        with pytest.raises(Notice, match="Приз не найден"):
            await game_prizes.prize_section(ctx, data)


async def test_the_plays_list_has_filters_and_the_choices_of_them(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    await _plays(sessionmaker)
    async with direct(sessionmaker, config, bot) as ctx:
        listing = await stats_games.games_section(
            ctx, AdmCb(section="st_game", action="list", value="today.a.0")
        )
        labels = _labels(listing)
        assert any(b.startswith("🎛 Тип:") for b in labels)
        assert any(b.startswith("🎮 Игра:") for b in labels)
        assert any(b.startswith("📅 Период:") for b in labels)
        assert "⬅️ Назад" in labels
        for action, head in (("kind", "🎛 Тип"), ("game", "🎮 Игра"), ("per", "📅 Период")):
            choice = await stats_games.games_section(
                ctx, AdmCb(section="st_game", action=action, value="today.a.0")
            )
            assert choice.text.startswith(head)
