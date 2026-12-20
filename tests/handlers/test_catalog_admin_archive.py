"""«🎬 Видео › Архив»: the panel, adding and removing links, called straight."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin.video_archive import archive_section, on_add, on_delete
from shop_bot.handlers.admin.video_cloud import FOLDER_KEY
from shop_bot.repos.uow import Uow
from shop_bot.services.errors import Notice
from tests.handlers.direct_messaging import Panel, labels, packed
from tests.unit.starter_fakes import setup

SCREENS = {"SendMessage", "EditMessageText"}


@pytest.fixture
async def panel(uow: Uow, sessionmaker: async_sessionmaker) -> AsyncIterator[Panel]:
    panel = Panel(uow, sessionmaker)
    yield panel
    await panel.close()


def _sent(panel: Panel) -> str:
    shown = [c for c in panel.bot.session.calls if type(c).__name__ in SCREENS]
    return str(shown[-1].text)


async def _type(panel: Panel, action: str, text: str) -> None:
    await archive_section(panel.ctx, packed("video_archive", action))
    handler = on_add if action == "add" else on_delete
    await handler(panel.message(text), panel.ctx, await panel.input_payload())


async def test_the_panel_shows_the_cloud_folder_and_its_refresh_button(panel: Panel) -> None:
    plain = await archive_section(panel.ctx, packed("video_archive"))
    assert "☁️ Импорт из Облака" in labels(plain) and "☁️ Папка Облака" not in plain.text
    await panel.ctx.uow.settings.set(FOLDER_KEY, "/Видео/Архив")
    linked = await archive_section(panel.ctx, packed("video_archive"))
    assert "☁️ Папка Облака: /Видео/Архив" in linked.text
    assert "🔄 Обновить: /Видео/Архив" in labels(linked)


async def test_added_links_are_counted_and_repeats_are_not_added_twice(panel: Panel) -> None:
    ask = await archive_section(panel.ctx, packed("video_archive", "add"))
    assert ask.text.startswith("Пришлите ссылки, которые нужно добавить")
    text = "https://mega.nz/file/a#key https://mega.nz/file/b#key"
    await _type(panel, "add", text)
    assert "Добавлено новых: 2 из 2, в архиве 2." in _sent(panel)
    await _type(panel, "add", "https://mega.nz/file/a#key")
    assert "Добавлено новых: 0 из 1, в архиве 2." in _sent(panel)
    with pytest.raises(Notice, match="Не нашёл ни одной ссылки"):
        await _type(panel, "add", "без ссылок")


async def test_removed_links_leave_the_archive(panel: Panel) -> None:
    await panel.ctx.uow.videos.add_links(
        ["https://mega.nz/file/a#key", "https://mega.nz/file/b#key"]
    )
    await _type(panel, "del", "https://mega.nz/file/a#key")
    assert "Удалено: 1 из 1, в архиве 1." in _sent(panel)


async def test_a_video_the_beginners_offer_needs_cannot_be_removed(
    panel: Panel, sessionmaker: async_sessionmaker
) -> None:
    await setup(sessionmaker, ordinary=0)
    with pytest.raises(Notice) as refused:
        await _type(panel, "del", "https://t.me/c/5555555555/1")
    text = str(refused.value)
    assert text.startswith("Удаление отменено целиком: видео нужны стартовым подборкам.")
    assert "Во включённой подборке: 1." in text
    assert "Выключите или измените общую подборку" in text
    assert len(await panel.ctx.uow.video_starter.inventory()) == 6
