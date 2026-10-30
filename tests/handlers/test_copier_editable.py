"""The copier's screens are DB screens: what the admin edits is what the user sees."""

from unittest.mock import AsyncMock

from aiogram import Bot
from aiogram.methods import EditMessageText
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.handlers.user.copier_live import StatusUpdater, _State
from shop_bot.keyboards.callbacks import SysCb
from shop_bot.repos.uow import Uow
from shop_bot.services.copier import CopierQueue
from shop_bot.services.seed_copier import COPIER_SCREENS
from tests.handlers import test_copier, test_copier_live
from tests.handlers.harness import Chatter

# Fixtures shared with the wizard tests.
config, queue, access = test_copier.config, test_copier.queue, test_copier.access
free_copier = test_copier.free_copier
walk_to_confirmation = test_copier.walk_to_confirmation


async def edit_screen(
    sessionmaker: async_sessionmaker, key: str, text: str | None = None, **labels: str
) -> None:
    """Sets the body of screen `key` and relabels its buttons by action: {action: new label}."""
    async with sessionmaker() as session:
        uow = Uow(session)
        screen = await uow.screens.get(key)
        assert screen is not None
        if text is not None:
            screen.text, screen.entities = text, []
        for button in screen.buttons:
            button.text = labels.get(button.action, button.text)
        await uow.commit()


async def test_every_copier_screen_is_listed_for_the_admin(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("🎨 Тексты и кнопки")
    titles = {spec["title"] for spec in COPIER_SCREENS.values()}
    assert titles <= set(admin.buttons())


async def test_admin_edits_step_one_in_place_and_the_user_sees_it(
    admin: Chatter, client: Chatter, queue: CopierQueue
) -> None:
    await admin.say("/start")
    await admin.press_data(SysCb(name="copier_new").pack())
    assert "Шаг 1 из 2" in admin.text()
    assert "✏️ Текст" in admin.buttons()  # edit mode: the admin row is under the screen
    await admin.press("✏️ Текст")
    await admin.say("Пришлите канал, откуда копируем")
    await admin.press("✅ Сохранить")

    await client.say("/start")
    await client.press_data(SysCb(name="copier_new").pack())
    assert client.text() == "Пришлите канал, откуда копируем"
    assert "✏️ Текст" not in client.buttons()


async def test_step_two_shows_the_admin_row_in_edit_mode(
    admin: Chatter, queue: CopierQueue, access: AsyncMock
) -> None:
    await admin.say("/start")
    await admin.press_data(SysCb(name="copier_new").pack())
    await admin.say("@source_news")  # a typed message: the handler composes from the DB too
    assert "Шаг 2 из 2" in admin.text()
    assert "🔘 Кнопки" in admin.buttons()


async def test_edited_confirmation_buttons_keep_their_actions(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    await edit_screen(
        sessionmaker,
        "copier_confirm",
        "Проверьте всё:",
        **{"sys:copier_confirm_start": "Поехали", "sys:channel_copier": "Не надо"},
    )
    await walk_to_confirmation(client)
    assert client.text().startswith("Проверьте всё:\n\n• Источник: @source_news")
    assert "🛡 Защита: 🛡 Безопасный (3-6с)" in client.buttons()  # the toggles' slot stays
    assert {"Поехали", "Не надо"} <= set(client.buttons())
    await client.press("Поехали")
    assert len(await test_copier.tasks(sessionmaker)) == 1
    assert "успешно запущено" in client.text()


async def test_paid_start_button_gets_the_price_after_its_edited_label(
    client: Chatter, sessionmaker: async_sessionmaker, queue: CopierQueue, access: AsyncMock
) -> None:
    async with sessionmaker() as session:
        await Uow(session).settings.set("copier_price_cents", "400")
        await session.commit()
    await edit_screen(sessionmaker, "copier_confirm", **{"sys:copier_confirm_paid": "Оплатить"})
    await walk_to_confirmation(client)
    assert "Оплатить $4" in client.buttons()
    assert "🚀 Запустить копирование" not in client.buttons()
    await client.press("Оплатить $4")
    assert "Недостаточно средств" in client.text()


async def test_status_screen_with_an_edited_header_still_updates_live(
    client: Chatter, bot: Bot, sessionmaker: async_sessionmaker
) -> None:
    await edit_screen(sessionmaker, "copier_status", "Идёт перенос", **{"sys:copier_stop": "Стоп"})
    task = await test_copier_live.running_task(sessionmaker)
    screen = await test_copier_live.status_screen(sessionmaker, task)
    stop = SysCb(name="copier_stop", arg=task.id).pack()
    assert [(s.text, s.callback) for s in screen.rows[0]][1] == ("Стоп", stop)
    await test_copier_live.on_status_screen(bot, task, sessionmaker)

    updater = StatusUpdater(interval=0.01, min_gap=0, clock=test_copier_live.Clock())
    assert await updater._tick(bot, client.user_id, sessionmaker, _State(frame=1))
    edit = [c for c in client.session.calls if isinstance(c, EditMessageText)][-1]
    assert (edit.text or "").startswith("Идёт перенос\n\n• Канал-источник: @src")
    assert "🕑" in (edit.text or "") and "Скопировано 21 из 50" in (edit.text or "")
