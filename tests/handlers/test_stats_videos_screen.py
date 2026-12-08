"""«🎬 Видео» of the statistics: its buttons (the source and the period open a choice, «Подробно»
numbers the lines), what the choices keep, the links on the numbers and the limits."""

from typing import Any

from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.admin_lists import PER_PAGE, VIDEOS_SHOWN
from tests.handlers.harness import Chatter
from tests.handlers.stats_data import add_links, add_order, add_user, ago, assert_short
from tests.handlers.test_stats_videos import line_count, open_videos, seed_orders

SHOP = "https://t.me/shop_test_bot?start="


def screen_call(admin: Chatter) -> Any:
    """The last message the bot sent or edited: its entities and link preview are there."""
    names = ("SendMessage", "EditMessageText", "SendPhoto", "EditMessageMedia")
    return [c for c in admin.session.calls if type(c).__name__ in names][-1]


def text_of(call: Any) -> tuple[str, list[MessageEntity]]:
    """The text of a screen and its entities: of the message, or under its picture."""
    if type(call).__name__ == "EditMessageMedia":
        return call.media.caption, call.media.caption_entities or []
    if type(call).__name__ == "SendPhoto":
        return call.caption, call.caption_entities or []
    return call.text, call.entities or []


def links_of(admin: Chatter) -> list[tuple[str, str]]:
    """(the text a link sits on, where it leads) for every link of the screen."""
    text, entities = text_of(screen_call(admin))
    data = text.encode("utf-16-le")
    return [
        (data[e.offset * 2 : (e.offset + e.length) * 2].decode("utf-16-le"), e.url or "")
        for e in entities
        if e.type == "text_link"
    ]


async def test_the_buttons_are_the_pager_details_the_two_choices_and_back(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for n in range(9):
            await add_order(s, 1, "video", await add_links(s, 1), ago(minutes=n + 1))
        await s.commit()
    await open_videos(admin)
    assert admin.buttons() == [
        "◀️",
        "1 / 2",
        "▶️",
        "🔍 Подробно",
        "📄 Текстом",
        "🎛 Источник: Все",
        "📅 Период: Сегодня",
        "⬅️ Назад",
        "🏠 Админка",
    ]
    assert_short(admin)
    for gone in ("Сегодня", "7 дней", "✅ Все", "🎮 Призы"):  # the old rows are not there
        assert gone not in admin.buttons()


async def test_the_source_choice_keeps_the_period_and_returns_to_page_one(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_orders(sessionmaker)
    await open_videos(admin, "7 дней")
    await admin.press("🎛 Источник")
    assert admin.buttons() == [
        "✅ Все",
        "💵 Покупки",
        "🎮 Призы",
        "🎁 Подарки",
        "💎 Премиум",
        "⬅️ Назад",
        "🏠 Админка",
    ]
    await admin.press("🎁 Подарки")
    assert "🎛 Источник: Подарки" in admin.buttons() and "📅 Период: 7 дней" in admin.buttons()
    assert "3 видео 👥 1 получатель" in admin.text() and line_count(admin) == 1
    assert "Подарки админа отправляются сразу" in admin.text()
    await admin.press("🎛 Источник")
    assert "✅ 🎁 Подарки" in admin.buttons()  # the chosen one is ticked
    await admin.press("🎮 Призы")
    assert "1 видео 👥 1 получатель" in admin.text() and "🎁" not in admin.text()
    assert "Подарки админа" not in admin.text()  # the note is for «Все» and «Подарки»
    await admin.press("🎛 Источник")
    await admin.press("⬅️ Назад")  # back from the choice: the list, nothing changed
    assert "🎛 Источник: Призы" in admin.buttons() and "1 видео" in admin.text()


async def test_the_period_choice_keeps_the_source(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await seed_orders(sessionmaker)
    await open_videos(admin)
    await admin.press("🎛 Источник")
    await admin.press("💵 Покупки")
    assert "2 видео 👥 1 получатель" in admin.text() and line_count(admin) == 1
    await admin.press("📅 Период")
    assert admin.buttons() == [
        "✅ Сегодня",
        "Вчера",
        "7 дней",
        "30 дней",
        "Всего",
        "⬅️ Назад",
        "🏠 Админка",
    ]
    await admin.press("Всего")
    assert "📅 Период: Всего" in admin.buttons() and "🎛 Источник: Покупки" in admin.buttons()
    assert "🎬 Выдано видео 📅 Всего" in admin.text()
    await admin.press("⬅️ Назад")  # to the statistics, the period stays
    assert "✅ Всего" in admin.buttons()


async def test_details_and_an_order_return_to_the_same_list_page_and_filters(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        for n in range(PER_PAGE + 2):
            await add_order(s, 1, "game", await add_links(s, 1), ago(minutes=n + 1))
        await add_order(s, 1, "video", await add_links(s, 1), ago(minutes=1))
        await s.commit()
    await open_videos(admin, "7 дней")
    await admin.press("🎛 Источник")
    await admin.press("🎮 Призы")
    await admin.press("▶️")
    assert line_count(admin) == 2 and "2 / 2" in admin.buttons()
    await admin.press("🔍 Подробно")
    assert admin.buttons() == ["9", "10", "⬅️ К списку", "🏠 Админка"]
    await admin.press("⬅️ К списку")
    assert "2 / 2" in admin.buttons() and "🎛 Источник: Призы" in admin.buttons()
    await admin.press("🔍 Подробно")
    await admin.press("10")
    assert "📦 Заказ №" in admin.text()
    await admin.press("⬅️ Назад")  # the order was opened from «Подробно»: back to it
    assert admin.buttons() == ["9", "10", "⬅️ К списку", "🏠 Админка"] and "10. " in admin.text()
    assert "Номер строки открывает заказ" in admin.text()
    await admin.press("⬅️ К списку")
    assert "2 / 2" in admin.buttons() and "🎛 Источник: Призы" in admin.buttons()
    assert "📅 Период: 7 дней" in admin.buttons()


async def test_every_shown_number_is_a_link_to_the_bot_and_the_rest_is_plain_text(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "buyer")
        links = await add_links(s, VIDEOS_SHOWN + 3)
        await add_order(s, 1, "gift", links, ago(minutes=1))
        await s.commit()
    await open_videos(admin)
    shown = [link.id for link in links[:VIDEOS_SHOWN]]
    assert links_of(admin) == [(f"№{n}", f"{SHOP}vid_{n}") for n in shown]
    assert "…ещё 3" in admin.text()  # the rest is counted, not linked
    await admin.press("📄 Текстом")  # the links stay on the text alone, with no preview card
    assert links_of(admin) == [(f"№{n}", f"{SHOP}vid_{n}") for n in shown]
    assert screen_call(admin).link_preview_options.is_disabled
    await admin.press("🔍 Подробно")
    assert len(links_of(admin)) == VIDEOS_SHOWN and screen_call(admin).link_preview_options


async def test_names_with_markup_characters_stay_text_and_the_links_stay_in_place(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as s:
        add_user(s, 1, "a_b_c")
        add_user(s, 2, None, "<b>Tom & 😀 Jerry</b>")
        for uid in (1, 2):
            await add_order(s, uid, "video", await add_links(s, 2), ago(minutes=uid))
        await s.commit()
    await open_videos(admin)
    text = admin.text()
    assert "👤 @a_b_c 🕐" in text and "👤 <b>Tom & 😀 Jerry</b> 🕐" in text
    call = screen_call(admin)
    sent = call.media if type(call).__name__ == "EditMessageMedia" else call
    assert sent.parse_mode is None  # nothing is parsed: the characters are shown as they are
    assert len(links_of(admin)) == 4 and all(a.startswith("№") for a, _ in links_of(admin))


async def test_the_longest_lines_still_fit_a_page(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    """Eight lines of gifts, each with the most numbers shown, a name of 128 characters
    and the biggest numbers: the page stays under the 4096 characters Telegram takes."""
    async with sessionmaker() as s:
        for n in range(1, PER_PAGE + 2):
            add_user(s, n, None, "н" * 128)
            links = [
                VideoLink(id=10**17 + n * 100 + k, url=f"https://mega.nz/file/{n}-{k}#key")
                for k in range(VIDEOS_SHOWN + 20)
            ]
            s.add_all(links)
            await s.flush()
            await add_order(s, n, "gift", links, ago(minutes=n))
        await s.commit()
    await open_videos(admin)
    assert line_count(admin) == PER_PAGE and "1 / 2" in admin.buttons()
    assert len(admin.text()) < 3000, len(admin.text())  # a good deal of room is left
    assert_short(admin)
    await admin.press("🔍 Подробно")
    assert_short(admin)
