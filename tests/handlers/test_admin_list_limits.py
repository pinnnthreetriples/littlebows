"""The platform's limits for the drill-down screens (a button's data is at most 64 bytes, a message
at most 4096 characters) and who may open them (only admins)."""

import pytest
from sqlalchemy import update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.games import Game
from shop_bot.handlers.admin import stats_games, stats_videos
from shop_bot.handlers.admin.admin_lists import order_cb
from shop_bot.handlers.admin.common import adm
from shop_bot.handlers.admin.stats import PERIODS, drill
from shop_bot.handlers.admin.stats_funnel import people_cb
from shop_bot.repos.day_visits import PLACES
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import (
    add_invoice,
    add_links,
    add_order,
    add_play,
    add_user,
    add_visit,
    ago,
    assert_short,
)

HUGE = 10**12  # far past any real order id; a page number far past any real list
SCREENS = (
    "st_vid",
    "st_game",
    "st_cash",
    "st_new",
    "st_promo",
    "st_act",
    "st_came",
    "delivery_list",
)


def worst_case() -> list[str]:
    """Every callback the new screens build, with the longest value and the largest numbers."""
    found = [order_cb(HUGE, HUGE, "delivery_list", "uncertain")]
    for period in PERIODS:
        found += [
            order_cb(HUGE, HUGE, "st_vid", stats_videos.value_of(period, "g")),
            drill("st_promo", period),
            *(
                adm("st_vid", action, 0, HUGE, stats_videos.value_of(period, "g"))
                for action in ("list", "detail", "src", "per")
            ),
            adm("st_game", "list", 0, HUGE, stats_games.value_of(period, "t", HUGE)),
            adm("st_cash", "list", 0, HUGE, f"{period}.t"),
            adm("st_new", "list", 0, HUGE, period),
            adm("st_act", "list", 0, HUGE, period),
            adm("st_came", "list", 0, HUGE, period),
            people_cb(period, "bought", "u", HUGE),
        ]
    found += [adm("delivery_list", "list", 0, HUGE, s) for s in ("uncertain", "sending")]
    return found


def test_every_callback_fits_telegrams_64_bytes_in_the_worst_case() -> None:
    for data in worst_case():
        assert len(data.encode()) <= 64, data


async def test_the_longest_names_and_titles_still_fit_a_message_on_every_list(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        await s.execute(update(Game).values(title="и" * 64))
        for n in range(1, 10):  # nine people: the first page is full
            name = f"u{n}".ljust(64, "x") if n % 2 else None
            add_user(s, n, name, "н" * 128, source="s" * 64)
            links = await add_links(s, 12)
            order = await add_order(
                s, n, "game", links, ago(minutes=n), delivery="sent", title="т" * 64
            )
            await add_play(s, n, ago(minutes=n), videos=12, order=order, free=n % 2 == 0)
            await add_invoice(s, n, ago(minutes=n), stars=80, promo_code="P" * 32, order=order)
            for place in PLACES:
                add_visit(s, n, ago(minutes=n), place)
        await s.commit()
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("🚚 Доставка")
    await admin.press("Отправлены")
    assert_short(admin)
    for button in ("🎬 Видео", "🎮 Игры", "💰 Выручка", "👥 Новые", "🔥 Активные"):
        await admin.say("/admin")
        await admin.press("📊 Статистика")
        await admin.press(button)
        assert_short(admin)
        assert "1 / 2" in admin.buttons(), button  # nine lines: really a full first page


@pytest.mark.parametrize("target", SCREENS)
async def test_a_customer_cannot_open_the_new_screens(
    client: Chatter, sessionmaker: async_sessionmaker, target: str
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "someone")
        order = await add_order(s, 1, "video", await add_links(s, 1), ago(minutes=1))
        await s.commit()
    await client.say("/start")
    before = len(client.session.calls)
    await client.press_data(adm(target, "list", 0, 1, "today"))
    await client.press_data(adm("order", "card", order.id, 1, "st_vid|today.a"))
    shown = {"SendMessage", "EditMessageText", "EditMessageMedia", "EditMessageCaption"}
    new = client.session.calls[before:]
    assert not [c for c in new if type(c).__name__ in shown]
