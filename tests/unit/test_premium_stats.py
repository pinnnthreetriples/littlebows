"""A premium sale in the admin statistics: the revenue line, the funnel, the lists and the order card."""

from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin import order_card, stats_funnel, stats_money, stats_videos
from shop_bot.handlers.admin.admin_lists import SOURCE_ICONS
from shop_bot.repos.list_rows import OrderCard, Totals, Who
from shop_bot.repos.stats import Money
from shop_bot.services.funnel import Bill, Cohort, Joined, funnel

AT = datetime(2026, 11, 14, 9, 44)
TZ = ZoneInfo("Europe/Moscow")


def test_the_revenue_has_its_own_premium_line_and_tab() -> None:
    lines = stats_money.head_lines("today", {"premium": Money(160, 200)}, 0, Totals(1, 1, 1))
    assert any(line.startswith("💎 Премиум") and "160" in line for line in lines)
    assert stats_money.KINDS["p"] == "premium" and "p" in stats_money.TABS


def test_the_funnel_counts_premium_payers_by_name() -> None:
    bills = (Bill(1, "premium", "stars", True, AT),)
    found = funnel(Cohort((Joined(1, AT, True),), (), bills), TZ, AT.date())
    assert found.paid_kinds == {"premium": 1}
    assert "💎 премиум 1" in stats_funnel.funnel_text("today", found, None)


def test_the_issued_list_filters_premium_and_the_card_names_its_reason() -> None:
    assert stats_videos.SOURCES["m"] == "premium" and "m" in stats_videos.FILTERS
    assert SOURCE_ICONS["premium"] == "💎"
    card = OrderCard(1, Who(7, "name", "First"), "premium", "💎 Эксклюзив", AT, None, None, ())
    assert order_card.reason_line(card) == "💎 премиум-выпуск"
