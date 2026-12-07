"""«☁️ Импорт из Облака» in the videos admin."""

import asyncio

import pytest
import respx
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.admin import video_cloud
from shop_bot.repos.uow import Uow
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.unit.mailru_fakes import LOGIN, PASSWORD, FakeCloud, file

IMPORT = "☁️ Импорт из Облака"


async def _account(maker: async_sessionmaker, *, password: str = PASSWORD) -> None:
    """The login and app password the admin saved in the settings."""
    async with maker() as session:
        uow = Uow(session)
        await uow.settings.set(LOGIN_KEY, LOGIN)
        await uow.settings.set(PASSWORD_KEY, password)
        await uow.commit()


@pytest.fixture(autouse=True)
def gate(monkeypatch: pytest.MonkeyPatch) -> asyncio.Event:
    """The job starts when the test says so, not after a delay: however slow the machine is, the
    «запущен» screen is on before the report."""
    opened = asyncio.Event()
    monkeypatch.setattr(video_cloud, "_settle", opened.wait)
    return opened


async def _finish(gate: asyncio.Event) -> None:
    """Lets the import run and waits for its report."""
    gate.set()
    await asyncio.gather(*video_cloud._tasks)
    gate.clear()


def _report(admin: Chatter) -> str:
    """The last text the bot put on the admin's screen, also the one a background job edited in."""
    texts = [
        c.text or ""
        for c in admin.session.calls
        if type(c).__name__ in {"SendMessage", "EditMessageText"} and c.chat_id == ADMIN_ID
    ]
    return texts[-1]


async def _open(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎬 Видео")
    await admin.press("📦 Архив")


@respx.mock
async def test_the_folder_is_imported_and_can_be_refreshed(
    admin: Chatter, sessionmaker: async_sessionmaker, gate: asyncio.Event
) -> None:
    await _account(sessionmaker)
    fake = FakeCloud({"/Видео": [file("/Видео", "a.mp4"), file("/Видео", "b.mp4")]})
    await _open(admin)
    assert "🔄" not in "".join(admin.buttons())
    await admin.press(IMPORT)
    assert "Пришлите путь к папке" in admin.text()
    await admin.say("Видео/")
    assert "Импорт запущен: папка /Видео" in admin.text()
    await _finish(gate)
    assert "Новых видео: 2" in _report(admin)
    assert sorted(fake.published) == ["/Видео/a.mp4", "/Видео/b.mp4"]
    await admin.press("⬅️ Архив")
    assert "📦 В архиве: 2" in admin.text() and "☁️ Папка Облака: /Видео" in admin.text()
    fake.tree["/Видео"].append(file("/Видео", "c.mp4"))
    await admin.press("🔄 Обновить: /Видео")
    await _finish(gate)
    assert "Новых видео: 1" in _report(admin) and "Уже были: 2" in _report(admin)


@respx.mock
async def test_a_missing_folder_is_reported_to_the_admin(
    admin: Chatter, sessionmaker: async_sessionmaker, gate: asyncio.Event
) -> None:
    await _account(sessionmaker)
    FakeCloud({})
    await _open(admin)
    await admin.press(IMPORT)
    await admin.say("Нет")
    await _finish(gate)
    assert "Импорт не удался" in _report(admin) and "нет такой папки" in _report(admin)


@respx.mock
async def test_a_second_import_waits_for_the_first(
    admin: Chatter, sessionmaker: async_sessionmaker, gate: asyncio.Event
) -> None:
    await _account(sessionmaker)
    FakeCloud({"/V": [file("/V", "a.mp4")]})
    await _open(admin)
    await admin.press(IMPORT)
    await admin.say("V")
    await admin.press("⬅️ Архив")
    await admin.press("🔄 Обновить: /V")
    assert "Импорт уже идёт" in admin.alerts()[-1]
    await _finish(gate)


@pytest.mark.parametrize("password", ["", "  "])
async def test_without_the_account_in_the_settings_the_import_says_so(
    admin: Chatter, sessionmaker: async_sessionmaker, password: str
) -> None:
    await _account(sessionmaker, password=password)
    await _open(admin)
    await admin.press(IMPORT)
    assert "Настройки → ☁️ Облако Mail.ru" in admin.alerts()[-1]
