from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.copier import CopierTask
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import CANCEL_EVENTS, AccessError, CopierQueue, Writer, parse_peer
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, USER_ID, Chatter


@pytest.fixture
def config() -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        admin_ids=frozenset({ADMIN_ID}),
        seed_demo=True,
        tg_api_id=1,
        tg_api_hash="hash",
    )


@pytest.fixture(autouse=True)
async def free_copier(sessionmaker: async_sessionmaker) -> None:
    """These tests are about the wizard; what a launch costs is tested in test_copier_billing."""
    async with sessionmaker() as session:
        await Uow(session).settings.set("copier_price_cents", "0")
        await session.commit()


@pytest.fixture
def queue(monkeypatch: pytest.MonkeyPatch) -> CopierQueue:
    """A queue without a worker: tasks just wait, so tests see what the handlers queued."""
    fresh = CopierQueue()
    CANCEL_EVENTS.clear()
    for module in ("copier", "copier_start"):
        monkeypatch.setattr(f"shop_bot.handlers.user.{module}.QUEUE", fresh)
    return fresh


@pytest.fixture
def access(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    """The channel checks talk to Telegram; here the requester always owns the target."""
    mock = AsyncMock(return_value=Writer("user", None, "target", "@copier_acc"))
    for module in ("copier", "copier_start"):
        monkeypatch.setattr(f"shop_bot.handlers.user.{module}.preflight", mock)
    monkeypatch.setattr("shop_bot.handlers.user.copier.check_source", AsyncMock(return_value=None))
    return mock


async def tasks(sessionmaker: async_sessionmaker) -> list[CopierTask]:
    async with sessionmaker() as session:
        return list((await session.scalars(select(CopierTask).order_by(CopierTask.id))).all())


async def walk_to_confirmation(client: Chatter) -> None:
    await client.say("/start")
    await client.press_data(SysCb(name="copier_new").pack())
    await client.say("@source_news")
    await client.say("@my_target_news")


def test_parse_peer_variations() -> None:
    assert parse_peer("@my_channel") == "@my_channel"
    assert parse_peer("https://t.me/durov") == "durov"
    assert parse_peer("http://telegram.me/durov") == "durov"
    assert parse_peer("t.me/durov") == "durov"
    assert parse_peer("-1001234567890") == -1001234567890
    assert parse_peer("https://t.me/c/1234567890/1") == -1001234567890

    with pytest.raises(ValueError, match="Пустой адрес"):
        parse_peer("   ")
    with pytest.raises(ValueError):
        parse_peer("просто какой-то текст")

    assert parse_peer("https://t.me/+AbCdEfGhIjK") == "https://t.me/+AbCdEfGhIjK"
    assert parse_peer("t.me/joinchat/AbCdEf") == "https://t.me/joinchat/AbCdEf"


async def test_copier_view_renders(client: Chatter, queue: CopierQueue) -> None:
    await client.say("/start")
    await client.press_data(SysCb(name="channel_copier").pack())
    assert "Копирование" in client.text()
    assert "🚀 Начать копирование" in client.buttons()
    assert "администратором и аккаунт-копировщик" in client.text()


async def test_copier_unavailable_without_api_credentials(
    client: Chatter, config: Settings, queue: CopierQueue
) -> None:
    config.tg_api_id = None
    await client.say("/start")
    await client.press_data(SysCb(name="channel_copier").pack())
    await client.press("🚀 Начать копирование")
    assert any("недоступно" in alert for alert in client.alerts())


async def test_copier_wizard_flow(client: Chatter, queue: CopierQueue, access: AsyncMock) -> None:
    await client.say("/start")
    await client.press_data(SysCb(name="channel_copier").pack())
    await client.press("🚀 Начать копирование")
    assert "Шаг 1 из 2" in client.text()

    # Invalid source input
    await client.say("   ")
    assert "Неверный формат" in client.text()

    # Valid source input
    await client.say("@source_news")
    assert "Шаг 2 из 2" in client.text()

    # Valid target input
    await client.say("@my_target_news")
    assert "Параметры копирования" in client.text()
    assert "@source_news" in client.text()
    assert "@my_target_news" in client.text()
    assert "Защита от спам-блока" in client.text()
    assert "🚀 Запустить копирование" in client.buttons()

    # Toggle safety preset: safe -> fast -> paranoid
    await client.press_data("copier_toggle_preset")
    assert "⚡ Быстрый" in client.text()

    await client.press_data("copier_toggle_preset")
    assert "🐢 Сверхзащита" in client.text()

    # Default clear mode is ➕ Дополнение (без удаления)
    assert "➕ Дополнение (без удаления)" in client.text()
    assert "➕ Режим: Дополнение" in client.buttons()

    # Toggle clear mode: none -> all
    await client.press_data("copier_toggle_clear")
    assert "🧹 Полная очистка канала" in client.text()
    assert "🧹 Режим: Полная очистка" in client.buttons()

    # Toggle clear mode: all -> selective
    await client.press_data("copier_toggle_clear")
    assert "Настройка выборочного удаления" in client.text()

    # Test invalid rule input
    await client.say("абракадабра")
    assert "Ошибка в правилах" in client.text()

    # Test valid rule input
    await client.say("сентябрь 2024, посты 12, 15")
    assert "План выборочного удаления" in client.text()
    assert "12, 15" in client.text()

    # Confirm filter
    await client.press_data("copier_filter_confirm")
    assert "Параметры копирования" in client.text()
    assert "🎯 Выборочная очистка" in client.text()
    assert "🎯 Режим: Выборочная очистка" in client.buttons()

    # Toggle clear mode: selective -> none
    await client.press_data("copier_toggle_clear")
    assert "➕ Дополнение (без удаления)" in client.text()
    assert "➕ Режим: Дополнение" in client.buttons()


async def test_confirmation_shows_writer_and_delete_after_copy_note(
    client: Chatter, queue: CopierQueue, access: AsyncMock
) -> None:
    await walk_to_confirmation(client)
    assert "аккаунт @copier_acc" in client.text()
    assert "премиум-эмодзи сохраняются" in client.text()
    await client.press_data("copier_toggle_clear")
    assert "только после" in client.text()

    access.return_value = Writer("bot", None, "target", "бот")
    await walk_to_confirmation(client)
    assert "Премиум-эмодзи в постах могут потеряться" in client.text()


async def test_foreign_channel_is_refused(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    access.side_effect = AccessError(
        "Копировать можно только в канал, где вы владелец или администратор."
    )
    await client.say("/start")
    await client.press_data(SysCb(name="channel_copier").pack())
    await client.press("🚀 Начать копирование")
    await client.say("@source_news")
    await client.say("@someone_elses_channel")
    assert "только в канал, где вы владелец" in client.text()
    assert "Параметры копирования" not in client.text()
    assert await tasks(sessionmaker) == []


async def test_start_rechecks_access_and_queues_nothing_when_refused(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    await walk_to_confirmation(client)
    access.side_effect = AccessError("Вы больше не администратор.")
    await client.press_data("copier_confirm_start")
    assert "больше не администратор" in client.text()
    assert await tasks(sessionmaker) == []


async def test_start_stores_all_params_and_queues(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    await walk_to_confirmation(client)
    await client.press_data("copier_toggle_preset")
    await client.press_data("copier_toggle_clear")
    await client.press_data("copier_confirm_start")

    (task,) = await tasks(sessionmaker)
    assert (task.user_id, task.source, task.target) == (USER_ID, "@source_news", "@my_target_news")
    assert (task.preset, task.clear_mode, task.writer_kind, task.status) == (
        "fast",
        "all",
        "user",
        "pending",
    )
    assert access.call_args.kwargs["need_delete"] is True
    assert queue.position(task.id) == 0
    assert "Публикует: аккаунт" in client.text() or "Копирование канала" in client.text()


async def test_selective_filter_is_persisted(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    await walk_to_confirmation(client)
    await client.press_data("copier_toggle_clear")
    await client.press_data("copier_toggle_clear")
    await client.say("сентябрь 2024\nпосты 45, 48")
    await client.press_data("copier_filter_confirm")
    await client.press_data("copier_confirm_start")

    (task,) = await tasks(sessionmaker)
    assert task.clear_mode == "selective"
    assert task.filter_data is not None
    assert task.filter_data["post_ids"] == [45, 48]
    assert len(task.filter_data["date_ranges"]) == 1


async def test_queue_position_and_one_task_per_user(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    queue.current = 999  # somebody else's job is running
    await walk_to_confirmation(client)
    await client.press_data("copier_confirm_start")
    (task,) = await tasks(sessionmaker)
    assert queue.position(task.id) == 2
    assert "Задача в очереди, позиция 2" in client.text()

    await walk_to_confirmation(client)
    await client.press_data("copier_confirm_start")
    assert len(await tasks(sessionmaker)) == 1
    assert any("уже есть задача" in alert for alert in client.alerts())


async def _foreign_task(sessionmaker: async_sessionmaker, queue: CopierQueue) -> int:
    async with sessionmaker() as session:
        task = CopierTask(user_id=555, source="@source_a", target="@target_b", status="pending")
        session.add(task)
        await session.commit()
        queue.enqueue(task.id)
        return task.id


async def test_stop_of_a_foreign_task_is_refused(
    client: Chatter, queue: CopierQueue, sessionmaker: async_sessionmaker
) -> None:
    task_id = await _foreign_task(sessionmaker, queue)
    await client.say("/start")
    await client.press_data(SysCb(name="copier_stop", arg=task_id).pack())
    assert "Задача не найдена." in client.alerts()
    (task,) = await tasks(sessionmaker)
    assert task.status == "pending"
    assert queue.position(task_id) is not None


async def test_stop_of_an_own_waiting_task_removes_it_from_the_queue(
    client: Chatter, queue: CopierQueue, access: AsyncMock, sessionmaker: async_sessionmaker
) -> None:
    await walk_to_confirmation(client)
    await client.press_data("copier_confirm_start")
    (task,) = await tasks(sessionmaker)
    await client.press_data(SysCb(name="copier_stop", arg=task.id).pack())
    assert queue.position(task.id) is None
    assert (await tasks(sessionmaker))[0].status == "cancelled"
    assert "Задача убрана из очереди." in client.alerts()
    assert (
        "⏹ Остановлено" in client.text()
    )  # the status screen is redrawn, not left on "Выполняется"


async def test_admin_can_stop_a_foreign_task(
    admin: Chatter, queue: CopierQueue, sessionmaker: async_sessionmaker
) -> None:
    task_id = await _foreign_task(sessionmaker, queue)
    await admin.say("/start")
    await admin.press_data(SysCb(name="copier_stop", arg=task_id).pack())
    assert (await tasks(sessionmaker))[0].status == "cancelled"
