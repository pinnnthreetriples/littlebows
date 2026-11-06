"""«👮 Админы»: only the main admin (the first ID of ADMIN_IDS) adds and removes admins."""

from datetime import datetime

import pytest
from aiogram import Bot
from aiogram.types import Chat, Message, MessageOriginHiddenUser, MessageOriginUser
from aiogram.types import User as TgUser

from shop_bot.config import Settings
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, TEST_TOKEN, Chatter, RecordingSession

ENV_ADMIN = 77  # an admin from .env who is not the first one
NEWBIE = 2002
PANEL = "⚙️ Админка магазина"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token=TEST_TOKEN, admin_ids=(ADMIN_ID, ENV_ADMIN))


async def _chatter(dp, bot: Bot, admin: Chatter, user_id: int) -> Chatter:
    assert isinstance(bot.session, RecordingSession)
    chatter = Chatter(dp, bot, admin.session, user_id)
    await chatter.say("/start")
    return chatter


async def _open_team(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press("⚙️ Настройки")
    await admin.press("👮 Админы")


async def _add_by_text(admin: Chatter, text: str) -> None:
    await admin.press("➕ Добавить админа")
    await admin.say(text)


async def test_the_main_admin_adds_and_removes_an_admin(dp, bot: Bot, admin: Chatter) -> None:
    newbie = await _chatter(dp, bot, admin, NEWBIE)
    await newbie.say("/admin")
    assert not newbie.text().startswith(PANEL)  # not an admin yet
    await _open_team(admin)
    assert "Главный админ: id 42" in admin.text()
    assert f"Из настроек сервера (.env): {ENV_ADMIN}" in admin.text()
    await _add_by_text(admin, str(NEWBIE))
    assert "теперь админ" in admin.text() and "🗑 @tester (2002)" in admin.buttons()
    commands = [c for c in admin.session.calls if type(c).__name__ == "SetMyCommands"]
    assert any(getattr(c.scope, "chat_id", None) == NEWBIE for c in commands)
    await newbie.say("/admin")
    assert newbie.text().startswith(PANEL) and "вы — админ" in newbie.text()
    await newbie.say("/start")
    assert newbie.menu()[-1] == ["⚙️ Админка"]  # the key under the chat comes with the rights
    await admin.press("🗑 @tester (2002)")
    assert "Убрать @tester (2002) из админов?" in admin.text()
    await admin.press("⬅️ Нет, оставить")
    assert "🗑 @tester (2002)" in admin.buttons()
    await admin.press("🗑 @tester (2002)")
    await admin.press("🗑 Да, убрать")
    assert "Админ убран" in admin.text() and "🗑 @tester (2002)" not in admin.buttons()
    assert any(type(c).__name__ == "DeleteMyCommands" for c in admin.session.calls)
    await newbie.say("/admin")
    assert not newbie.text().startswith(PANEL)


async def test_an_added_admin_has_every_right_but_the_admins(
    dp, bot: Bot, admin: Chatter, sessionmaker
) -> None:
    newbie = await _chatter(dp, bot, admin, NEWBIE)
    await _open_team(admin)
    await _add_by_text(admin, str(NEWBIE))
    await newbie.say("/admin")
    for section in ("📊 Статистика", "🎬 Видео", "👥 Пользователи", "📣 Рассылка"):
        await newbie.press(section)
        assert not newbie.text().startswith(PANEL)
        await newbie.press("🏠 Админка")
    await newbie.press("⚙️ Настройки")
    assert "💳 Оплата" in newbie.buttons() and "👮 Админы" not in newbie.buttons()
    for action, item in (("list", 0), ("add", 0), ("del", ENV_ADMIN), ("delok", NEWBIE)):
        await newbie.press_data(AdmCb(section="admins", action=action, item_id=item).pack())
        assert newbie.alerts()[-1] == "Админов добавляет и удаляет только главный админ."
    async with sessionmaker() as session:
        assert await Uow(session).admins.ids() == [NEWBIE]


async def test_an_admin_from_env_who_is_not_the_first_cannot_manage_admins(
    dp, bot: Bot, admin: Chatter
) -> None:
    second = await _chatter(dp, bot, admin, ENV_ADMIN)
    await second.say("/admin")
    assert second.text().startswith(PANEL) and "вы — админ" in second.text()
    await second.press("⚙️ Настройки")
    assert "👮 Админы" not in second.buttons()
    await second.press_data(AdmCb(section="admins").pack())
    assert "только главный админ" in second.alerts()[-1]


async def test_admins_are_found_by_tag_or_a_forwarded_message(
    dp, bot: Bot, admin: Chatter, sessionmaker
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.users.touch(3003, "ivan", "Иван", None)
        await uow.users.touch(3004, None, "Мария", None)
        await uow.commit()
    await _open_team(admin)
    await _add_by_text(admin, "@Ivan")
    assert "@ivan (3003) теперь админ" in admin.text()
    await admin.press("➕ Добавить админа")
    forwarded = Message(
        message_id=7,
        date=datetime.now(),
        chat=Chat(id=ADMIN_ID, type="private"),
        from_user=admin._user(),
        text="Привет",
        forward_origin=MessageOriginUser(
            date=datetime.now(), sender_user=TgUser(id=3004, is_bot=False, first_name="Мария")
        ),
    )
    await admin._feed(message=forwarded)
    assert "Мария (3004) теперь админ" in admin.text()
    async with sessionmaker() as session:
        assert await Uow(session).admins.ids() == [3003, 3004]


async def test_wrong_people_are_refused(dp, bot: Bot, admin: Chatter) -> None:
    await _open_team(admin)
    await admin.press("➕ Добавить админа")
    for text, reason in (
        ("@nobody", "Не нашёл такого пользователя"),
        ("123456", "Не нашёл такого пользователя"),
    ):
        await admin.say(text)
        assert reason in admin.text()
    hidden = Message(
        message_id=8,
        date=datetime.now(),
        chat=Chat(id=ADMIN_ID, type="private"),
        from_user=admin._user(),
        text="Привет",
        forward_origin=MessageOriginHiddenUser(date=datetime.now(), sender_user_name="Скрыт"),
    )
    await admin._feed(message=hidden)
    assert "скрыл своё имя" in admin.text()
    await _chatter(dp, bot, admin, NEWBIE)
    await admin.say("2002")
    assert "теперь админ" in admin.text()
    await admin.press("➕ Добавить админа")
    await admin.say("2002")
    assert "уже админ" in admin.text()


async def test_the_admins_of_env_cannot_be_removed_in_the_bot(admin: Chatter) -> None:
    await admin.say("/admin")
    await admin.press_data(AdmCb(section="admins", action="delok", item_id=ENV_ADMIN).pack())
    assert "Админов из .env меняют только в .env" in admin.alerts()[-1]
