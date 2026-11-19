"""«🎬 Видео» is cut by object: the summary, the archive, the channels, the beginners' offer, the
prices and the delivery. Each setting has one place; older buttons open the summary."""

import pytest
from aiogram.types import Chat

from shop_bot.handlers.admin import video_starter
from shop_bot.handlers.admin.common import adm, home
from shop_bot.handlers.admin.video_starter_view import route
from shop_bot.repos.uow import Uow
from shop_bot.repos.video_starter import CHANNEL
from tests.handlers.harness import Chatter
from tests.handlers.test_video_sources import change_channel
from tests.unit.starter_channel_fakes import MAIN, START, channels

HOME_TEXT = "🎬 Видео\n"


async def open_videos(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")


@pytest.mark.parametrize(
    ("entry", "crumb", "back"),
    [
        ("📦 Архив", "🎬 Видео › Архив", "⬅️ Видео"),
        ("📺 Каналы", "🎬 Видео › Каналы", "⬅️ Видео"),
        ("🌱 Новичкам", "🎬 Видео › Новичкам", "⬅️ Видео"),
        ("💲 Цены", "🎬 Видео › Цены", "⬅️ Видео"),
        ("🚚 Доставка", "🎬 Видео › Доставка", "Назад"),
    ],
)
async def test_every_section_opens_and_leads_back_to_the_summary(
    admin: Chatter, entry: str, crumb: str, back: str
) -> None:
    await open_videos(admin)
    assert admin.text().startswith(HOME_TEXT)
    await admin.press(entry)
    assert admin.text().startswith(crumb)
    assert back in admin.buttons() and "🏠 Админка" in admin.buttons()
    await admin.press(back)
    assert admin.text().startswith(HOME_TEXT)


async def test_beginners_channel_videos_lead_back_to_the_offer(admin: Chatter) -> None:
    await open_videos(admin)
    await admin.press("🌱 Новичкам")
    await admin.press("🎞 Видео канала")
    assert admin.text().startswith("🎬 Видео › Новичкам › Видео канала")
    assert {"➕ Добавить видео", "🔄 Сканировать", "⬅️ Новичкам"} <= set(admin.buttons())
    await admin.press("⬅️ Новичкам")
    assert admin.text().startswith("🎬 Видео › Новичкам")


async def test_the_summary_reads_the_saved_settings_and_never_asks_telegram(
    admin: Chatter, bot, monkeypatch, sessionmaker
) -> None:
    await channels(sessionmaker)

    async def forbidden(*_args, **_kwargs):
        raise AssertionError("the summary must not call Telegram")

    monkeypatch.setattr(bot, "get_chat", forbidden)
    monkeypatch.setattr(bot, "get_chat_member", forbidden)
    await open_videos(admin)
    text = admin.text()
    assert "📦 Архив: 8 · продано 0 на $0" in text
    assert "📺 Каналы: основной подключён, новичков подключён" in text
    assert "🌱 Новичкам: включено, по 5" in text
    assert admin.buttons()[:5] == ["📦 Архив", "📺 Каналы", "🌱 Новичкам", "💲 Цены", "🚚 Доставка"]
    assert START not in text and MAIN not in text


async def test_the_summary_names_a_missing_channel(admin: Chatter) -> None:
    await open_videos(admin)
    assert "📺 Каналы: основной не подключён, новичков не подключён" in admin.text()
    assert "🌱 Новичкам: выключено" in admin.text()


async def test_the_channels_screen_has_no_video_counters_and_changes_both_channels(
    admin: Chatter, bot, monkeypatch, sessionmaker
) -> None:
    await channels(sessionmaker)

    async def get_chat(reference):
        return Chat(id=int(reference), type="channel", title="Канал")

    monkeypatch.setattr(bot, "get_chat", get_chat)
    await open_videos(admin)
    await admin.press("📺 Каналы")
    text = admin.text()
    assert "Основной · обычная продажа" in text and "Новичков · первые покупки" in text
    assert "Видео в архиве" not in text and "готовы к выдаче" not in text
    assert "подборка" not in text.split("Каналы меняются")[0]
    assert admin.buttons()[:3] == ["✏️ Основной", "✏️ Новичков", "🔁 Поменять местами"]
    await change_channel(admin, "starter")
    await admin.say("-1008888888888")
    assert admin.text().startswith("✅ Сохранено.\n\n🎬 Видео › Каналы")
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL) == "-1008888888888"


async def test_the_offer_has_no_channel_action_any_more(admin: Chatter, sessionmaker) -> None:
    assert "channel" not in video_starter.PROMPTS
    assert "channel" not in video_starter.INPUT_HANDLERS
    await open_videos(admin)
    await admin.press("🌱 Новичкам")
    assert not {"✏️ Изменить канал", "➕ Подключить канал", "📺 Оба канала"} & set(admin.buttons())
    await admin.press_data(route("channel"))  # a button of an old message
    assert admin.text().startswith("🎬 Видео › Новичкам")
    assert "Отмена" not in admin.buttons()
    async with sessionmaker() as session:
        assert await Uow(session).settings.get(CHANNEL) == ""


async def test_old_buttons_of_the_summary_open_the_summary(admin: Chatter) -> None:
    await open_videos(admin)
    for action, value in (("set", "video_channel_id"), ("add", ""), ("set", "video_price_cents")):
        await admin.press_data(adm("videos", action, value=value))
        assert admin.text().startswith(HOME_TEXT)
        assert "Отмена" not in admin.buttons()


async def test_a_price_question_returns_to_the_prices_screen(admin: Chatter) -> None:
    await open_videos(admin)
    await admin.press("💲 Цены")
    await admin.press("⬇️ Минимум")
    assert "Отмена" in admin.buttons()
    await admin.press("Отмена")
    assert admin.text().startswith("🎬 Видео › Цены")
    await admin.press("⬆️ Максимум")
    await admin.say("40")
    assert admin.text().startswith("🎬 Видео › Цены") and "⬆️ Максимум: 40" in admin.buttons()


async def test_the_settings_have_one_link_to_the_videos(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    markup = admin.markup().inline_keyboard
    links = [b for row in markup for b in row if b.callback_data == adm("videos")]
    assert [b.text for b in links] == ["🎬 Видео"]
    assert not {"📺 Каналы видео"} & set(admin.buttons())
    assert all("video_sources" not in (b.callback_data or "") for row in markup for b in row)
    assert all("video_starter" not in (b.callback_data or "") for row in markup for b in row)
    await admin.press("🎬 Видео")
    assert admin.text().startswith(HOME_TEXT)
    assert home() in {b.callback_data for row in admin.markup().inline_keyboard for b in row}
