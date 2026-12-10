"""«🎬 Видео › Архив» and «🎬 Видео › Цены» in the admin: the links, both prices and the counts."""

from io import BytesIO

import pytest
from aiogram import Bot
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from tests.handlers.harness import Chatter


async def _open(admin: Chatter, section: str = "📦 Архив") -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press(section)


async def _setting(maker: async_sessionmaker, key: str) -> str:
    async with maker() as session:
        return await Uow(session).settings.get(key)


async def test_links_are_added_in_batches_and_removed(admin: Chatter) -> None:
    await _open(admin)
    assert "📦 В архиве: 0" in admin.text()
    await admin.press("➕ Добавить")
    await admin.say("https://mega.nz/file/a#1\nhttps://mega.nz/file/b#2 и https://mega.nz/file/a#1")
    assert "Добавлено новых: 2 из 3, в архиве 2." in admin.text()
    await admin.say("https://mega.nz/file/c#3")
    assert "Добавлено новых: 1 из 1, в архиве 3." in admin.text()
    await admin.press("✅ Готово")
    assert "🎬 Видео › Архив" in admin.text() and "📦 В архиве: 3" in admin.text()
    await admin.press("➖ Удалить")
    await admin.say("https://mega.nz/file/b#2")
    assert "Удалено: 1 из 1, в архиве 2." in admin.text()
    await admin.say("тут нет ссылок")
    hints = [c.text or "" for c in admin.session.calls if type(c).__name__ == "SendMessage"]
    assert "Не нашёл ни одной ссылки" in hints[-1]


async def test_links_come_from_a_text_file(
    admin: Chatter, bot: Bot, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def download(*_args: object, **_kwargs: object) -> BytesIO:
        return BytesIO(b"https://mega.nz/file/x#1\r\nhttps://mega.nz/file/y#2\r\n")

    monkeypatch.setattr(bot, "download", download)
    await _open(admin)
    await admin.press("➕ Добавить")
    await admin.send_document("links.txt")
    assert "Добавлено новых: 2 из 2, в архиве 2." in admin.text()


async def test_price_counts_and_limits_are_settings(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await _open(admin, "💲 Цены")
    assert "💲 $1" in admin.buttons() and "⭐ 80" in admin.buttons()
    await admin.press("💲 $1")
    await admin.say("0,5")
    assert "🎬 Видео › Цены" in admin.text() and "💲 $0.50" in admin.buttons()
    await admin.press("⭐ 80")
    await admin.say("много")  # refused, the input stays open
    await admin.say("0")
    await admin.say("45")
    assert "⭐ 45" in admin.buttons()
    await admin.press("🔢 Кнопки: 1, 2, 5")
    await admin.say("1, 3, 10")
    assert "🔢 Кнопки: 1, 3, 10" in admin.buttons()
    await admin.press("⬆️ Максимум: 50")
    await admin.say("20")
    await admin.press("⬇️ Минимум: 1")
    await admin.say("30")  # above the maximum: refused, the input stays open
    await admin.say("2")
    assert "⬇️ Минимум: 2" in admin.buttons() and "⬆️ Максимум: 20" in admin.buttons()
    assert await _setting(sessionmaker, "video_price_cents") == "50"
    assert await _setting(sessionmaker, "video_price_stars") == "45"
    assert await _setting(sessionmaker, "video_options") == "1,3,10"


async def test_the_shop_screen_follows_the_settings(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("video_options", "2,4,6")
        await uow.videos.add_links(["https://mega.nz/file/a#k"])
        await uow.commit()
    await client.say("/start")
    await client.open_videos()
    assert client.buttons()[:3] == ["2 видео", "4 видео", "6 видео"]
    assert [len(row) for row in client.markup().inline_keyboard[:2]] == [2, 1]


async def test_the_video_screens_are_editable(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    for title in (
        "Купить видео",
        "Видео: обычное",
        "Видео: премиум раскуплен",
        "Видео: скоро будет",
        "Оплата",
        "Счёт на оплату",
        "Мой архив",
        "Поддержка",
        "Полный доступ",
    ):
        assert title in admin.buttons()


async def test_admin_adds_channel_post_range(admin: Chatter) -> None:
    await _open(admin)
    await admin.press("➕ Добавить")
    await admin.say("https://t.me/c/5555555555/ 1-3")
    assert "Добавлено новых: 3 из 3, в архиве 3." in admin.text()
