"""The admin panel's lines and refusals, the pool panel, the team and the typed-value plumbing,
called straight."""

from typing import Any

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import common, menu, stars_pool, team
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import stars_pool as pool
from shop_bot.services.errors import Notice
from shop_bot.services.lifetime import utc_now
from shop_bot.services.stars_bot import POOL
from tests.handlers.direct_ctx import calls, direct, pressed, typed
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN
from tests.unit.premium_fakes import three_channels

HELPER = 77
SPARE = "3:spare"  # noqa: S105 - fake test token


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, HELPER))


def _labels(rendered) -> list[str]:
    return [spec.text for row in rendered.rows for spec in row]


async def test_the_panel_counts_the_starter_and_premium_videos_once_there_are_channels(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        assert await menu.starter_line(ctx) == [] and await menu.premium_line(ctx) == []
    await three_channels(sessionmaker)
    async with direct(sessionmaker, config, bot) as ctx:
        assert (await menu.starter_line(ctx))[0].startswith("🎞 Видео для новичков: ")
        assert (await menu.premium_line(ctx))[0].startswith("💎 Премиум-видео: ")


async def test_an_unknown_section_is_answered_with_an_alert(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        data = {
            "bot": bot,
            "uow": ctx.uow,
            "state": ctx.state,
            "config": config,
            "edit_mode": False,
        }
        await menu.on_section(pressed(bot), AdmCb(section="nowhere"), **data)
    alert = calls(bot, "AnswerCallbackQuery")[-1]
    assert alert.text == "Раздел не найден." and alert.show_alert


async def _input(bot: Bot, ctx, **extra: Any) -> None:
    data = {"bot": bot, "uow": ctx.uow, "state": ctx.state, "config": ctx.config}
    await common.handle_input(typed(bot, "1"), **data, edit_mode=False, **extra)


async def test_a_typed_message_with_no_input_asked_for_clears_the_step(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.state.set_state(common.AdminInput.value)
        await ctx.put(admin_input={"kind": "gone"})
        await _input(bot, ctx)
        assert await ctx.state.get_state() is None
    assert not calls(bot, "SendMessage")


async def test_a_value_that_cannot_be_read_asks_again(
    sessionmaker: async_sessionmaker,
    config: Settings,
    bot: Bot,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(*_: Any) -> None:
        raise ValueError

    monkeypatch.setitem(common.INPUTS, "broken", broken)
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.put(admin_input={"kind": "broken"})
        await _input(bot, ctx)
    assert "Не получилось разобрать значение" in calls(bot, "SendMessage")[-1].text


async def test_the_pool_panel_lists_the_spare_bots_and_offers_to_remove_them(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.uow.settings.set(pool.LIMIT, "10000")
        await ctx.uow.settings.set(POOL, pool.dump([pool.Spare(SPARE, "sparebot")]))
        panel = await stars_pool.pool_panel(ctx, "Ок. ")
    assert panel.text.startswith("Ок. 🔄 Обойма ботов для звёзд.")
    assert (
        "Лимит на одного бота: 10 000 ⭐" in panel.text
        and "Сейчас принимает: не подключён" in panel.text
    )
    assert "1. @sparebot — свободен, ещё не работал" in panel.text
    assert "🗑 Убрать 1. @sparebot" in _labels(panel) and "✏️ Лимит: 10 000" in _labels(panel)


async def test_a_waiting_spare_shows_when_its_stars_can_be_withdrawn(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    spare = pool.Spare(SPARE, "", filled_at=utc_now(), stars=1500)
    async with direct(sessionmaker, config, bot) as ctx:
        await ctx.uow.settings.set(POOL, pool.dump([spare]))
        panel = await stars_pool.pool_panel(ctx)
    assert "бот 3 — ждёт, 1 500 ⭐, вывод с " in panel.text
    assert "Лимит на одного бота: выключен" in panel.text


async def test_the_team_asks_before_removing_an_admin(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        ask = await team.team_section(ctx, AdmCb(section="admins", action="del", item_id=555))
    assert ask.text == "Убрать id 555 из админов? Он потеряет доступ к админке."
    assert _labels(ask)[:2] == ["🗑 Да, убрать", "⬅️ Нет, оставить"]


async def test_an_admin_is_not_added_when_nobody_with_that_id_started_the_bot(
    sessionmaker: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(sessionmaker, config, bot) as ctx:
        with pytest.raises(Notice, match="Не нашёл такого пользователя"):
            await team.on_add(typed(bot, "999999"), ctx, {})
