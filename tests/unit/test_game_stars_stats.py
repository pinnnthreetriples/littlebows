"""The game stars bought (services/games/wallet.py) in the admin statistics: the revenue line, its
tab, the payment line and the funnel."""

from datetime import datetime
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin import stats_funnel, stats_money
from shop_bot.handlers.admin.stats_money_card import goods_rank
from shop_bot.repos.list_rows import PayInfo, PayRow, Totals, Who
from shop_bot.repos.stats import Money
from shop_bot.services.funnel import Bill, Cohort, Joined, funnel

AT = datetime(2026, 11, 14, 9, 44)
TZ = ZoneInfo("Europe/Moscow")


def test_the_revenue_has_its_own_game_stars_line_and_tab() -> None:
    found = {"video": Money(80, 0), "game_stars": Money(250, 0)}
    lines = stats_money.head_lines("today", found, 0, Totals(2, 1, 1))
    assert "🌟 Звёзды игр ⭐ 250" in "\n".join(lines)
    assert stats_money.KINDS["s"] == "game_stars" and "s" in stats_money.TABS
    assert [line.label for line in goods_rank(found).lines] == ["Видео", "Звёзды игр"]


def test_a_top_up_payment_names_its_stars() -> None:
    pay = PayInfo("game_stars", 250, "stars", 250, 0, None, False)
    assert "🌟 ×250" in stats_money.pay_line(PayRow(Who(7, "nick", "Анна"), AT, pay), TZ)


def test_the_funnel_counts_game_stars_payers_by_name() -> None:
    bills = (Bill(1, "game_stars", "stars", True, AT),)
    found = funnel(Cohort((Joined(1, AT, True),), (), bills), TZ, AT.date())
    assert found.paid_kinds == {"game_stars": 1}
    assert "🌟 звёзды 1" in stats_funnel.funnel_text("today", found, None)
