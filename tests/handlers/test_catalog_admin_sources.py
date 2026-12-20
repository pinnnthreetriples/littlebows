"""«🎬 Видео › Каналы»: what is connected, the swap, the replacement and the clean-up, called
straight with a channel list that answers from a fake `get_chat`."""

from collections.abc import AsyncIterator

import pytest
from aiogram.types import Chat
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.video_premium import on_premium_value
from shop_bot.handlers.admin.video_sources import fingerprint, on_value, sources_section
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL
from shop_bot.services.channel_posts import CHANNEL_KEY, PREMIUM_CHANNEL, ChannelVideo
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed
from tests.unit.starter_channel_fakes import MAIN, START, channels


@pytest.fixture
async def panel(
    uow: Uow, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)

    async def get_chat(reference: int | str) -> Chat:
        return Chat(id=int(reference), type="channel", title=f"Канал {reference}")

    monkeypatch.setattr(panel.bot, "get_chat", get_chat)
    yield panel
    await panel.close()


async def _others(maker: async_sessionmaker, how_many: int = 3) -> None:
    """Videos of a third Telegram channel in the ordinary archive."""
    async with maker() as session:
        uow = Uow(session)
        for n in range(1, how_many + 1):
            await uow.videos.capture(
                ChannelVideo(-1006666666666, n, None, f"o{n}", f"ou{n}", "video")
            )
        await session.commit()


async def _screen(panel: Panel, action: str = "list", value: str = ""):
    return await sources_section(panel.ctx, packed("video_sources", action, value=value))


async def _type(panel: Panel, action: str, text: str) -> None:
    await _screen(panel, action)
    await on_value(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_overview_names_the_three_channels(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    overview = await _screen(panel)
    assert f"«Канал {MAIN}» · {MAIN}" in overview.text and f"«Канал {START}»" in overview.text
    assert "3️⃣ Премиум · ограниченные выпуски" in overview.text
    assert {"✏️ Основной", "✏️ Новичков", "🔁 Поменять местами", "💎 Премиум-канал"} <= set(
        labels(overview)
    )


async def test_the_main_screen_with_no_channel_asks_to_connect_one(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await _others(sessionmaker, 1)
    main = await _screen(panel, "main")
    assert "📦 В архиве: 1 видео" in main.text and "Подключите канал основной продажи." in main.text
    assert "➕ Подключить канал" in labels(main)


async def test_the_main_screen_counts_own_and_other_videos_and_offers_the_clean_up(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    await _others(sessionmaker)
    main = await _screen(panel, "main")
    assert "📦 В архиве из этого канала: 8 видео" in main.text
    assert "📚 Из других каналов: 3 видео" in main.text
    assert {"🔁 Заменить канал", "➕ Сменить, прежние оставить"} <= set(labels(main))
    assert "🧹 Убрать видео других каналов (3)" in labels(main)


async def test_the_starter_screen_counts_the_videos_of_its_channel(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    starter = await _screen(panel, "starter")
    assert "🎞 Видео канала: 6 · готовы к выдаче: 6" in starter.text
    assert "🔁 Сменить канал" in labels(starter)
    await panel.ctx.uow.settings.set(CHANNEL, "")
    none = await _screen(panel, "starter")
    assert "➕ Подключить канал" in labels(none) and "🎞 Видео канала" not in none.text


async def test_the_prompts_say_how_to_name_a_channel(panel: Panel) -> None:
    keep = await _screen(panel, "main_keep")
    assert (
        "Перешлите сюда любой пост из основного канала" in keep.text
        and "0 — отключить" in keep.text
    )
    replace = await _screen(panel, "main_replace")
    assert "Прежние видео уберутся только после вашего подтверждения." in replace.text
    assert (await panel.input_payload())["mode"] == "replace"


async def test_a_typed_channel_is_saved_and_a_bad_one_is_refused(panel: Panel) -> None:
    await _type(panel, "main_keep", "-1007777777777")
    assert await panel.ctx.uow.settings.get(CHANNEL_KEY) == "-1007777777777"
    with pytest.raises(Notice, match="Пришлите ID вида -100… или @username канала."):
        await _type(panel, "main_keep", "канал")
    with pytest.raises(Notice, match="Нужен отдельный канал, отличный от основного"):
        await _type(panel, "starter_change", "-1007777777777")


async def test_a_premium_channel_with_ordinary_videos_asks_before_taking_them(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        await Uow(session).videos.capture(
            ChannelVideo(-1009999999999, 1, None, "f1", "u1", "video")
        )
        await session.commit()
    await _screen(panel, "premium_change")
    await on_premium_value(panel.message("-1009999999999"), panel.ctx, {})
    assert await panel.ctx.uow.settings.get(PREMIUM_CHANNEL) == ""
    sent = [c for c in panel.bot.session.calls if type(c).__name__ == "SendMessage"]
    assert sent


async def test_the_swap_asks_then_changes_the_roles(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    ask = await _screen(panel, "swap")
    assert (
        f"Основной станет: {START}" in ask.text
        and "Новая стартовая подборка выключится" in ask.text
    )
    done = await _screen(panel, "apply", fingerprint((MAIN, START)))
    assert done.text.startswith("✅ Каналы поменялись местами.")
    assert await panel.ctx.uow.settings.get(CHANNEL_KEY) == START
    assert await panel.ctx.uow.settings.get(CHANNEL) == MAIN


async def test_a_stale_or_unready_swap_is_refused(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    with pytest.raises(Notice, match="Сначала подключите оба канала."):
        await _screen(panel, "swap")
    await channels(sessionmaker)
    with pytest.raises(Notice, match="Каналы изменились. Откройте обмен заново"):
        await _screen(panel, "apply", "stale")


async def test_the_clean_up_shows_what_goes_and_removes_the_other_videos(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    await _others(sessionmaker)
    ask = await _screen(panel, "main_clean")
    assert "🧹 Убрать 3 видео других каналов из выдачи?" in ask.text
    assert "Останется: 8 видео этого канала." in ask.text
    with pytest.raises(Notice, match="Основной канал изменился"):
        await _screen(panel, "clean_apply", "-1002222222222")
    done = await _screen(panel, "clean_apply", MAIN)
    assert done.text.startswith("✅ Из выдачи убрано: 3 видео.")
    with pytest.raises(Notice, match="Видео других каналов в архиве нет."):
        await _screen(panel, "main_clean")


async def test_the_clean_up_refuses_when_nothing_would_be_left_to_sell(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await panel.ctx.uow.settings.set(CHANNEL_KEY, MAIN)
    await panel.ctx.uow.commit()
    await _others(sessionmaker, 1)
    with pytest.raises(Notice, match="бот пока не знает ни одного видео"):
        await _screen(panel, "main_clean")


async def test_the_replacement_shows_its_effect_and_then_does_it(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await channels(sessionmaker)
    await _type(panel, "main_replace", "-1003333333333")
    sent = [c for c in panel.bot.session.calls if type(c).__name__ == "SendMessage"]
    assert sent and "Заменить основной канал?" in str(sent[-1].text)
    assert "Останется: 0 видео нового канала." in str(sent[-1].text)
    assert "⚠️ Всё равно заменить" in str(sent[-1].reply_markup)
    done = await _screen(panel, "replace_apply", "-1003333333333")
    assert done.text.startswith("✅ Канал заменён. Из выдачи убрано: 8 видео.")
    assert await panel.ctx.uow.settings.get(CHANNEL_KEY) == "-1003333333333"


@pytest.mark.parametrize(
    ("raw", "hint"),
    [
        ("0", "Пришлите ID вида -100… или @username нового канала."),
        (MAIN, "Этот канал уже основной."),
        (START, "Для основного нужен канал, отличный от канала новичков."),
    ],
)
async def test_a_wrong_replacement_channel_is_refused(
    panel: Panel, sessionmaker: async_sessionmaker, raw: str, hint: str
) -> None:
    await channels(sessionmaker)
    with pytest.raises(Notice, match=hint):
        await _type(panel, "main_replace", raw)
