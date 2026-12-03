"""The look of «Статистика → 🎬 Видео» and of the order card: signs and spaces, no « · » between
the parts, and never the client's id. Checked on rows built for every source and every state."""

from datetime import datetime
from itertools import product
from zoneinfo import ZoneInfo

from shop_bot.handlers.admin.admin_lists import video_line
from shop_bot.handlers.admin.order_card import STATES, card_text
from shop_bot.handlers.admin.stats_videos import GIFT_NOTE, head_of
from shop_bot.repos.list_rows import (
    OrderCard,
    OrderRow,
    PayInfo,
    PlayInfo,
    Totals,
    VideoItem,
    Who,
)

TZ = ZoneInfo("Europe/Moscow")
AT = datetime(2026, 11, 14, 9, 44)
CLIENT_ID = 987654321
BASE = "https://t.me/shop_test_bot?start="
WHOS = [
    Who(CLIENT_ID, "ivan_k", "Иван"),
    Who(CLIENT_ID, None, "Иван Петров"),
    Who(CLIENT_ID, None, None),
]
SOURCES = ["video", "game", "gift", "shop", None, "zzz"]
PAYS = [
    PayInfo("video", 1, "stars", 80, 0, "SALE", True),
    PayInfo("video", 1, "cryptobot", 0, 250, None, False),
    PayInfo("video", 1, "promo", 0, 0, "FREE", False),
]
PLAYS = [PlayInfo("Кости", True, 2, 0, "Джекпот"), PlayInfo("Колесо фортуны", False, 0, 1, None)]
ITEMS = tuple(
    VideoItem(link_id or None, f"https://mega.nz/file/{n}#key", status, 3, "ошибка", AT)
    for n, (link_id, status) in enumerate(product((589, 0), [*STATES, None]), start=1)
)


def lines() -> list[str]:
    ids = (7, 589, 590, 591, 592, 593, 594, 0)
    return [
        video_line(OrderRow(who, AT, ids, 412, source, "Кости"), TZ, BASE)[0]
        for who, source in product(WHOS, SOURCES)
    ]


def cards() -> list[str]:
    found = []
    for who, source, pay, play in product(WHOS, SOURCES, [None, *PAYS], [None, *PLAYS]):
        card = OrderCard(412, who, source, "🎬", AT, pay, play, ITEMS)
        found.append(card_text(card, TZ))
    return found


def screens() -> list[str]:
    heads = [
        head_of(period, Totals(87, 87, 17)) for period in ("today", "yday", "d7", "d30", "all")
    ]
    return [*heads, GIFT_NOTE, *lines(), *cards()]


def test_no_dot_between_the_parts_and_no_client_id() -> None:
    for text in set(screens()):
        assert " · " not in text and "·" not in text, text
        assert str(CLIENT_ID) not in text, text


def test_the_rows_of_every_source_and_state_were_really_built() -> None:
    assert len(lines()) == len(WHOS) * len(SOURCES) and len(cards()) > 100
    assert any("🗑 удалено" in text for text in cards())  # the cases are not all the same
