"""The look of the other screens of «Статистика» (games, new people, active people, promo codes,
revenue, the main screen) and of «Доставка»: signs and spaces, no « · » between the parts, and never
the client's id. Checked on rows built for every kind, every state and every way a name is missing."""

from datetime import datetime
from itertools import product
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin import (
    delivery_list,
    stats_funnel,
    stats_funnel_people,
    stats_games,
    stats_money,
    stats_people,
)
from shop_bot.handlers.admin.admin_lists import PER_PAGE
from shop_bot.handlers.admin.stats import (
    LEGEND,
    PERIODS,
    money,
    period_line,
    sources_line,
)
from shop_bot.repos.list_rows import (
    ActiveRow,
    NewUserRow,
    PayInfo,
    PayRow,
    PlayRow,
    PromoUseRow,
    Totals,
    Who,
)
from shop_bot.repos.stats import Money
from shop_bot.services.funnel import Bill, Cohort, Joined, Play, funnel
from tests.architecture.test_video_screen_text import CLIENT_ID, PAYS, TZ, WHOS

AT = datetime(2026, 11, 14, 9, 44)
LONG = Who(CLIENT_ID, "u" * 64, "н" * 128)
TELEGRAM_LIMIT = 4096


def play_lines(tz: ZoneInfo = TZ) -> list[str]:
    prizes = [(0, 0, None), (2, 0, "Джекпот"), (0, 3, None), (1, 1, None)]
    return [
        stats_games.play_line(PlayRow(who, AT, game, free, videos, tries, title), tz)
        for who, game, free, (videos, tries, title) in product(
            WHOS, ["Колесо фортуны", None], [True, False], prizes
        )
    ]


def people_lines(tz: ZoneInfo = TZ) -> list[str]:
    news = [
        stats_people.new_line(NewUserRow(who, AT, src), tz) for who in WHOS for src in ("vk", None)
    ]
    promos = [
        stats_people.promo_line(PromoUseRow(who, AT, code), tz)
        for who in WHOS
        for code in ("SALE", None)
    ]
    active = [
        stats_people.active_line(ActiveRow(who, AT, played, paid), tz)
        for who, played, paid in product(WHOS, [True, False], [True, False])
    ]
    funnel = [
        stats_funnel_people.people_line(who, AT, signs, tz)
        for who in WHOS
        for signs in ("🎮 🧾 🔁", "")
    ]
    return [*news, *promos, *active, *funnel]


def pay_lines(tz: ZoneInfo = TZ) -> list[str]:
    pays = [
        PayInfo(kind, item, p.method, p.stars, p.cents, p.promo_code, p.refunded)
        for p, kind, item in product(PAYS, ["video", "full_access", "game_tries", "zzz"], [0, 1, 3])
    ]
    return [stats_money.pay_line(PayRow(who, AT, pay), tz) for who, pay in product(WHOS, pays)]


def heads() -> list[str]:
    found: list[str] = []
    for period in PERIODS:
        totals = Totals(124, 87, 38)
        sums = {"video": Money(3000, 8000), "full_access": Money(1000, 3000)}
        sums["game_tries"] = Money(500, 0)
        found += [
            stats_games.head_of(period, totals),
            "\n".join(stats_money.head_lines(period, sums, 160, totals, 25)),
            "\n".join(stats_money.head_lines(period, {}, 0, Totals())),
            *(delivery_list.head_of(status, totals) for status in delivery_list.STATES),
            period_line(period, 12, Money(4500, 12000)),
            period_line(period, None, Money()),
        ]
    return found


def notes() -> list[str]:
    return [
        stats_games.LEGEND,
        stats_people.ACTIVE_LEGEND,
        LEGEND,
        delivery_list.NOTE,
        delivery_list.SENT_NOTE,
        money(Money(80, 250)),
        sources_line([("vk_october", 12), ("tg", 3)]),
        *funnel_texts(),
    ]


def funnel_texts() -> list[str]:
    """«📈 Воронка» with payers, empty, and with and without the period before."""
    joined = Joined(1, AT, True)
    bills = (Bill(1, "video", "stars", True, AT), Bill(1, "full_access", "heleket", True, AT))
    full = funnel(Cohort((joined,), (Play(1, AT, "free"),), bills), TZ, AT.date())
    empty = funnel(Cohort(), TZ, AT.date())
    return [
        stats_funnel.funnel_text(period, found, before)
        for period in PERIODS
        for found in (full, empty)
        for before in (full, empty, None)
    ]


def screens() -> list[str]:
    return [*heads(), *notes(), *play_lines(), *people_lines(), *pay_lines()]


def test_no_dot_between_the_parts_and_no_client_id() -> None:
    for text in set(screens()):
        assert "·" not in text, text
        assert str(CLIENT_ID) not in text, text


def test_the_rows_of_every_kind_were_really_built() -> None:
    assert len(play_lines()) == 3 * 2 * 2 * 4 and len(pay_lines()) == 3 * 3 * 4 * 3
    assert len(set(people_lines())) > 20  # the cases are not all the same
    text = "\n".join(people_lines())
    assert "🔥 👤" in text and "🏷 код удалён" in text and "🎮 💵 👤" in text  # the rare ones too
    assert "👤 —" in text and "🔗 vk" in text


def test_a_full_page_of_the_longest_lines_fits_a_telegram_message() -> None:
    pay = PayInfo("game_tries", 12, "stars", 99999, 0, "P" * 32, True)
    lines = [
        stats_money.pay_line(PayRow(LONG, AT, pay), TZ),
        stats_games.play_line(PlayRow(LONG, AT, "и" * 64, False, 12, 12, "п" * 64), TZ),
        stats_people.new_line(NewUserRow(LONG, AT, "s" * 64), TZ),
        stats_people.promo_line(PromoUseRow(LONG, AT, "P" * 32), TZ),
    ]
    sums = {kind: Money(99999, 99999) for kind in ("video", "full_access", "game_tries")}
    head = "\n".join(stats_money.head_lines("d30", sums, 99999, Totals(999, 999, 999), 99999))
    for line in lines:
        page = "\n".join(f"{n}. {line}" for n in range(1, PER_PAGE + 1))
        assert len(f"{head}\n\n{page}\n\n{stats_games.LEGEND}") <= TELEGRAM_LIMIT, line
