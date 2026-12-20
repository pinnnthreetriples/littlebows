"""«🎬 Видео»: the summary, the prices, the delivery queue and its lists, called straight."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.video_delivery import VideoDelivery
from shop_bot.db.models.videos import VideoLink
from shop_bot.handlers.admin.delivery_list import delivery_list
from shop_bot.handlers.admin.order_card import order_section
from shop_bot.handlers.admin.video_delivery import delivery_panel
from shop_bot.handlers.admin.video_link import on_video_link
from shop_bot.handlers.admin.video_prices import on_setting, prices_section
from shop_bot.handlers.admin.videos import videos_section
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed
from tests.handlers.harness import ADMIN_ID
from tests.handlers.stats_data import add_links, add_order, add_user, ago


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


async def _queue(panel: Panel) -> dict[str, int]:
    """One order waiting, one that needs a check (with an error) and a sent one."""
    session = panel.ctx.uow.session
    add_user(session, 11, "buyer")
    links = await add_links(session, 4)
    pending = await add_order(session, 11, "video", links[0:1], ago(minutes=3), delivery="pending")
    unsure = await add_order(session, 11, "video", links[1:3], ago(minutes=2), delivery="uncertain")
    await add_order(session, 11, "video", links[3:4], ago(minutes=1), delivery="sent")
    stale = VideoDelivery.status.in_(("pending", "uncertain"))
    await session.execute(update(VideoDelivery).where(stale).values(last_error="ответ потерян"))
    await panel.ctx.uow.commit()
    return {"pending": pending.id, "unsure": unsure.id}


async def test_the_summary_counts_the_archive_the_channels_and_the_premium_switch(
    panel: Panel,
) -> None:
    await panel.ctx.uow.videos.add_links(
        ["https://mega.nz/file/a#key", "https://mega.nz/file/b#key"]
    )
    card = await videos_section(panel.ctx, packed("videos"))
    assert "📦 Архив: 2 · продано 0 на $0" in card.text
    assert (
        "📺 Каналы: основной не подключён, новичков не подключён, премиум не подключён" in card.text
    )
    assert "💎 Продажи премиума: включены" in card.text
    assert {"📦 Архив", "📺 Каналы", "🌱 Новичкам", "💲 Цены", "🚚 Доставка"} <= set(labels(card))
    assert "⏸ Выключить продажи премиума" in labels(card)


async def test_the_main_admin_switches_premium_sales_from_the_summary(panel: Panel) -> None:
    off = await videos_section(panel.ctx, packed("videos", "premium_off"))
    assert "💎 Продажи премиума: выключены" in off.text
    assert "▶️ Включить продажи премиума" in labels(off)
    on = await videos_section(panel.ctx, packed("videos", "premium_on"))
    assert "💎 Продажи премиума: включены" in on.text


async def test_a_helper_does_not_get_the_premium_switch(panel: Panel) -> None:
    panel.ctx.user_id = ADMIN_ID + 1
    card = await videos_section(panel.ctx, packed("videos"))
    assert not any("продажи премиума" in label for label in labels(card))
    with pytest.raises(Notice, match="только главный админ"):
        await videos_section(panel.ctx, packed("videos", "premium_off"))


async def test_the_price_panel_shows_every_value_and_asks_for_each(panel: Panel) -> None:
    shown = await prices_section(panel.ctx, packed("video_prices"))
    assert shown.text.startswith("🎬 Видео › Цены") and "⬅️ Видео" in labels(shown)
    assert any(label.startswith("🔢 Кнопки:") for label in labels(shown))
    ask = await prices_section(panel.ctx, packed("video_prices", "set", value="video_min"))
    assert "Наименьшее «Своё количество»" in ask.text
    assert (await panel.input_payload())["key"] == "video_min"


async def _answer(panel: Panel, key: str, text: str) -> None:
    await prices_section(panel.ctx, packed("video_prices", "set", value=key))
    await on_setting(panel.message(text), panel.ctx, await panel.input_payload())


async def test_typed_prices_are_saved_in_cents_stars_and_buttons(panel: Panel) -> None:
    settings = panel.ctx.uow.settings
    await _answer(panel, "video_price_cents", "2,5")
    await _answer(panel, "video_price_stars", "90")
    await _answer(panel, "video_options", "2, 10")
    await _answer(panel, "video_max", "500")
    assert await settings.get("video_price_cents") == "250"
    assert await settings.get("video_price_stars") == "90"
    assert await settings.get("video_options") == "2,10"
    assert await settings.get("video_max") == "500"


@pytest.mark.parametrize(
    ("key", "text", "hint"),
    [
        ("video_price_stars", "0", "Нужно целое число звёзд"),
        ("video_options", "1, 0", "Суммы должны быть положительными"),
        ("video_options", "1, 99999", "Нужно целое число от 1 до 10000"),
        ("video_min", "0", "Нужно целое число от 1 до 10000"),
        ("video_min", "100000", "Нужно целое число от 1 до 10000"),
        ("video_max", "1", "Максимум не может быть меньше минимума"),
    ],
)
async def test_a_wrong_price_value_is_refused(panel: Panel, key: str, text: str, hint: str) -> None:
    await _answer(panel, "video_min", "5")
    with pytest.raises(Notice, match=hint):
        await _answer(panel, key, text)


async def test_a_minimum_above_the_maximum_is_refused(panel: Panel) -> None:
    await _answer(panel, "video_max", "50")
    with pytest.raises(Notice, match=r"Минимум не может быть больше максимума \(50\)"):
        await _answer(panel, "video_min", "60")


async def test_a_question_left_from_an_old_screen_asks_to_reopen(panel: Panel) -> None:
    await prices_section(panel.ctx, packed("video_prices", "set", value="video_min"))
    payload = {**await panel.input_payload(), "key": "gone"}
    with pytest.raises(Notice, match="Откройте «Видео › Цены» заново"):
        await on_setting(panel.message("5"), panel.ctx, payload)


async def test_the_queue_shows_the_counters_and_the_orders_that_need_a_look(panel: Panel) -> None:
    ids = await _queue(panel)
    screen = await delivery_panel(panel.ctx, packed("video_delivery"))
    assert "Ожидают: 1 · отправляются: 0 · требуют проверки: 2 · отправлены: 1" in screen.text
    assert f"заказ №{ids['unsure']}, покупатель 11: uncertain, попыток 0." in screen.text
    assert "ответ потерян" in screen.text
    assert {"Отправлены · 1", "Ожидают · 1", "Требуют проверки · 2"} <= set(labels(screen))
    assert f"📦 Заказ №{ids['pending']}" in labels(screen)
    assert "Обновить" in labels(screen) and "Назад" in labels(screen)


async def test_a_check_is_confirmed_before_the_delivery_is_closed(panel: Panel) -> None:
    await _queue(panel)
    row = next(
        r
        for r in await panel.ctx.uow.deliveries.problems(offset=0, limit=10)
        if r.status == "uncertain"
    )
    ask = await delivery_panel(panel.ctx, packed("video_delivery", "sent", row.id))
    assert ask.text.startswith("Уточните у покупателя") and "Подтвердить" in labels(ask)
    after = await delivery_panel(panel.ctx, packed("video_delivery", "sent", row.id, "confirm"))
    assert "требуют проверки: 1" in after.text and "отправлены: 2" in after.text
    with pytest.raises(Notice, match="Заказ отменён или состояние отправки уже изменилось"):
        await delivery_panel(panel.ctx, packed("video_delivery", "retry", row.id, "confirm"))


async def test_a_missing_delivery_is_not_found(panel: Panel) -> None:
    with pytest.raises(Notice, match="Отправка не найдена."):
        await delivery_panel(panel.ctx, packed("video_delivery", "sent", 9999))


async def test_each_state_lists_its_people_and_an_unknown_one_lists_the_sent(panel: Panel) -> None:
    await _queue(panel)
    waiting = await delivery_list(panel.ctx, packed("delivery_list", "list", value="pending"))
    assert waiting.text.startswith("🚚 Ожидают отправки\n1 видео 👥 1 получатель")
    assert "Подарки админа отправляются сразу" in waiting.text
    assert "начало отправки" not in waiting.text and "⬅️ Назад" in labels(waiting)
    sent = await delivery_list(panel.ctx, packed("delivery_list", "list", value="nope"))
    assert sent.text.startswith("🚚 Отправлены\n1 видео") and "начало отправки" in sent.text
    empty = await delivery_list(panel.ctx, packed("delivery_list", "list", value="sending"))
    assert empty.text.startswith("🚚 Отправляются сейчас\n0 видео 👥 0 получателей")


async def test_an_unknown_order_is_not_found(panel: Panel) -> None:
    with pytest.raises(Notice, match="Заказ не найден."):
        await order_section(panel.ctx, packed("order", "card", 9999))


async def test_a_link_to_an_external_video_deletes_the_typed_command(
    panel: Panel,
) -> None:
    uow = panel.ctx.uow
    await uow.videos.add_links(["https://mega.nz/file/ext#key"])
    link = await uow.session.scalar(select(VideoLink))
    assert link is not None
    data = {
        "bot": panel.bot,
        "uow": uow,
        "state": panel.state,
        "config": panel.config,
        "edit_mode": False,
        "is_admin": True,
    }
    await on_video_link(panel.message("/start vid_1"), link.id, **data)
    names = [type(c).__name__ for c in panel.bot.session.calls]
    assert "DeleteMessage" in names and "SendMessage" in names
