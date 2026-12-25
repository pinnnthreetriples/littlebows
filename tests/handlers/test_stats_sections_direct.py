"""«📊 Статистика»: every section called straight in the test's own task, over seeded data."""

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.handlers.admin import (
    stats_came,
    stats_card,
    stats_funnel_card,
    stats_funnel_people,
    stats_money,
    stats_people,
    stats_scenarios_card,
    stats_site,
    stats_videos,
)
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.span import ALL_TIME
from shop_bot.services.render import Rendered
from tests.handlers.direct_ctx import direct
from tests.handlers.stats_data import add_invoice, add_links, add_order, add_play, add_user, ago


def _labels(screen: Rendered) -> list[str]:
    return [spec.text for row in screen.rows for spec in row]


def _data(section: str, value: str = "all", action: str = "list") -> AdmCb:
    return AdmCb(section=section, action=action, item_id=0, page=1, value=value)


TITLES = {
    "st_cash": "💰",
    "st_vid": "🎬",
    "st_new": "👥 Новые",
    "st_promo": "🏷 Промокоды",
    "st_act": "🔥",
    "st_came": "👣 Заходили",
    "st_fun": "📈",
    "st_site": "🌐",
    "st_scn": "🎬",
}


@pytest.fixture
async def seeded(sessionmaker: async_sessionmaker) -> async_sessionmaker:
    async with sessionmaker() as s:
        add_user(s, 1, "payer", "Первый")
        add_user(s, 2, "bob", "Bob")
        await add_invoice(s, 1, ago(minutes=9), stars=80)
        await add_invoice(s, 2, ago(minutes=8), kind="full_access", method="cryptobot", cents=250)
        links = await add_links(s, 2)
        await add_order(s, 1, "vk_october", links, ago(minutes=7), delivery="sent")
        await add_play(s, 1, ago(minutes=6))
        await s.commit()
    return sessionmaker


@pytest.mark.parametrize("period", ["all", "today", "d7", "d30"])
async def test_the_main_screen_shows_the_periods_and_the_sections(
    seeded: async_sessionmaker, config: Settings, bot: Bot, period: str
) -> None:
    async with direct(seeded, config, bot) as ctx:
        screen = await stats_card.stats_section(ctx, _data("stats", period, "list"))
    assert screen.text.startswith("📊 Статистика")
    assert "t.me/" in screen.text and "vk_october" in screen.text
    assert any("Выручка" in label for label in _labels(screen))


@pytest.mark.parametrize(
    "module, section",
    [
        (stats_money.money_section, "st_cash"),
        (stats_videos.videos_section, "st_vid"),
        (stats_people.new_section, "st_new"),
        (stats_people.promo_section, "st_promo"),
        (stats_people.active_section, "st_act"),
        (stats_came.came_section, "st_came"),
        (stats_funnel_card.funnel_section, "st_fun"),
        (stats_site.site_section, "st_site"),
        (stats_scenarios_card.scenarios_section, "st_scn"),
    ],
)
@pytest.mark.parametrize("period", ["all", "today", "d7"])
async def test_each_section_opens_for_each_period(
    seeded: async_sessionmaker, config: Settings, bot: Bot, module, section: str, period: str
) -> None:
    async with direct(seeded, config, bot) as ctx:
        screen = await module(ctx, _data(section, period))
    assert screen.text.startswith(TITLES[section]) and len(screen.text) <= 4096


async def test_the_people_behind_a_funnel_step_are_listed(
    seeded: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(seeded, config, bot) as ctx:
        screen = await stats_funnel_people.people_section(ctx, _data("st_fwho", "all.free.n"))
    assert "Не сделали" in screen.text and "@bob" in screen.text
    assert "⬅️ Назад" in _labels(screen)


async def test_the_picture_switch_turns_the_look_over_and_keeps_it(
    seeded: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(seeded, config, bot) as ctx:
        first = await stats_card.stats_section(ctx, _data("stats", "all", "look"))
        assert "🖼 Картинкой" in _labels(first)
        second = await stats_card.stats_section(ctx, _data("stats", "all", "look"))
        assert "📄 Текстом" in _labels(second)


async def test_the_totals_of_the_plays_count_plays_and_people(
    seeded: async_sessionmaker, config: Settings, bot: Bot
) -> None:
    async with direct(seeded, config, bot) as ctx:
        totals = await ctx.uow.stat_lists.plays_totals(ALL_TIME, None, None)
    assert (totals.rows, totals.people) == (1, 1)
