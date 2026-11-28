"""«⚙️ Настройки», the cloud account, the backup and the translations in Discord."""

import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

from aiogram.exceptions import TelegramBadRequest

from shop_bot.discord_ui.admin import backup, runtime
from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.reply import Attachment, Download, ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services import messenger
from shop_bot.services.render import Rendered
from shop_bot.services.translate import drain
from tests.unit.discord_ui.admin.helpers import (
    ADMIN,
    OWNER,
    adm,
    calls,
    config,
    fits_discord,
    labels,
    person,
    press,
    submit,
    text_of,
)
from tests.unit.discord_ui.pay_fakes import FakeSender


async def modal(uow: Uow, user, packed: str) -> ModalSpec:
    reply = await press(uow, user, config(), packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


async def test_the_menu_of_settings_has_the_groups_and_the_admins(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    menu = await press(uow, owner, config(), adm("settings"))
    assert isinstance(menu, Rendered)
    assert {"💳 Оплата", "🤖 Описание бота", "💾 Резервная копия", "👮 Админы"} <= set(labels(menu))
    fits_discord(menu)
    other = await press(uow, await person(uow, ADMIN), config(), adm("settings"))
    assert "👮 Админы" not in labels(other) and "☁️ Облако Mail.ru" not in labels(other)


async def test_heleket_is_switched_on_and_off_with_the_other_payments(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    pay = await press(uow, owner, config(), adm("settings", value="pay"))
    assert "Оплата криптой через Heleket: вкл" in labels(pay)
    assert "Heleket: ключи не заданы" in text_of(pay)
    fits_discord(pay)
    off = await press(uow, owner, config(), adm("settings", "toggle", value="heleket_enabled"))
    assert "Оплата криптой через Heleket: выкл" in labels(off)
    assert await uow.settings.get("heleket_enabled") == "0"
    on = await press(uow, owner, config(), adm("settings", "toggle", value="heleket_enabled"))
    assert "Оплата криптой через Heleket: вкл" in labels(on)
    keys = config(heleket_merchant_id="m", heleket_api_key="k")
    assert "ключи заданы" in text_of(await press(uow, owner, keys, adm("settings", value="pay")))


async def test_the_stars_bot_is_not_a_discord_matter(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    pay = await press(uow, owner, config(), adm("settings", value="pay"))
    assert adm("settings", "stars_bot") not in calls(pay)
    forged = await press(uow, owner, config(), adm("settings", "stars_bot"))
    assert isinstance(forged, Notice) and "в Telegram" in forged.text


async def test_a_number_option_is_typed_in_a_modal_with_its_value_shown(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    await uow.settings.set("invoice_minutes", "45")
    spec = await modal(uow, owner, adm("settings", "edit", value="invoice_minutes"))
    assert spec.name == PREFIX + "setting" and spec.inputs[0].default == "45"
    assert spec.title == "Сколько минут действует счёт"
    bad = await submit(uow, owner, config(), spec, "abc")
    assert isinstance(bad, Notice) and "Попробуйте ещё раз" in bad.text
    done = await submit(uow, owner, config(), spec, "90")
    assert isinstance(done, Rendered) and "Сколько минут действует счёт: 90" in labels(done)
    assert await uow.settings.get("invoice_minutes") == "90"


async def test_the_description_is_pushed_to_telegram_when_the_bot_is_there(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    spec = await modal(uow, owner, adm("settings", "edit", value="bot_description"))
    without = await submit(uow, owner, config(), spec, "Магазин")
    assert "когда запустится Telegram-бот" in text_of(without)
    assert await uow.settings.get("bot_description") == "Магазин"
    bot = SimpleNamespace(set_my_description=AsyncMock(), set_my_short_description=AsyncMock())
    runtime.install(bot, None)
    await submit(uow, owner, config(), spec, "Лучший магазин")
    bot.set_my_description.assert_awaited_once_with(description="Лучший магазин")
    short = await modal(uow, owner, adm("settings", "edit", value="bot_short_description"))
    await submit(uow, owner, config(), short, "Коротко")
    bot.set_my_short_description.assert_awaited_once_with(short_description="Коротко")
    bot.set_my_description.side_effect = TelegramBadRequest(method=SimpleNamespace(), message="no")
    failed = await submit(uow, owner, config(), spec, "Ещё")
    assert "Telegram не принял" in text_of(failed)
    assert await uow.settings.get("bot_description") == "Ещё"
    too_long = await submit(uow, owner, config(), spec, "я" * 513)
    assert isinstance(too_long, Notice)


async def test_the_cloud_account_is_the_main_admins(uow: Uow) -> None:
    owner, helper = await person(uow, OWNER), await person(uow, ADMIN)
    assert isinstance(await press(uow, helper, config(), adm("cloud")), Notice)
    login = await modal(uow, owner, adm("cloud", "ask", value="login"))
    assert login.name == PREFIX + "cloud_login"
    assert isinstance(await submit(uow, owner, config(), login, "no-at-sign"), Notice)
    saved = await submit(uow, owner, config(), login, "shop@mail.ru")
    assert "Логин сохранён" in text_of(saved) and "shop@mail.ru" in text_of(saved)
    password = await modal(uow, owner, adm("cloud", "ask", value="password"))
    assert password.name == PREFIX + "cloud_password"
    done = await submit(uow, owner, config(), password, "app-secret")
    assert "Пароль сохранён" in text_of(done) and "app-secret" not in text_of(done)
    assert isinstance(await submit(uow, owner, config(), password, ""), Notice)
    cleared = await press(uow, owner, config(), adm("cloud", "clear"))
    assert "отключён" in text_of(cleared)


def database(path: Path) -> str:
    with closing(sqlite3.connect(path)) as conn:
        conn.execute("CREATE TABLE settings (key TEXT, value TEXT)")
    return f"sqlite+aiosqlite:///{path.as_posix()}"


async def test_the_backup_comes_as_a_file(uow: Uow, sessionmaker, tmp_path: Path) -> None:
    owner = await person(uow, OWNER)
    cfg = config(database_url=database(tmp_path / "bot.db"))
    panel = await press(uow, owner, cfg, adm("backup"))
    assert "📦 Сделать копию сейчас" in labels(panel)
    unavailable = await press(uow, owner, cfg, adm("backup", "make"))
    assert isinstance(unavailable, Notice) and "доступно в Telegram" in unavailable.text
    runtime.install(SimpleNamespace(), sessionmaker)
    reply = await press(uow, owner, cfg, adm("backup", "make"))
    assert isinstance(reply, Download)
    sent = await reply.make()
    assert isinstance(sent, Attachment) and sent.name.endswith(".zip")
    assert sent.data[:2] == b"PK" and "Картинок: 0 из 0" in sent.caption


async def test_a_backup_too_big_for_discord_is_left_to_telegram(
    uow: Uow, sessionmaker, tmp_path: Path, monkeypatch
) -> None:
    owner = await person(uow, OWNER)
    runtime.install(SimpleNamespace(), sessionmaker)
    monkeypatch.setattr(backup, "MAX_BYTES", 10)
    cfg = config(database_url=database(tmp_path / "bot.db"))
    reply = await press(uow, owner, cfg, adm("backup", "make"))
    assert isinstance(reply, Download)
    told = await reply.make()
    assert isinstance(told, str) and "до 10 МБ" in told and "доступно в Telegram" in told


async def test_only_sqlite_is_backed_up(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    runtime.install(SimpleNamespace(), None)
    cfg = config(database_url="postgresql+asyncpg://x/y")
    reply = await press(uow, owner, cfg, adm("backup", "make"))
    assert isinstance(reply, Notice) and "SQLite" in reply.text


async def test_the_translations_run_in_the_background_and_report_in_a_message(
    uow: Uow, sessionmaker
) -> None:
    owner = await person(uow, OWNER)
    sender = FakeSender()
    messenger.set_discord(sender)
    try:
        assert isinstance(await press(uow, owner, config(), adm("translate", "run")), Notice)
        runtime.install(None, sessionmaker)
        ask = await press(uow, owner, config(), adm("translate"))
        assert "✅ Перевести" in labels(ask)
        started = await press(uow, owner, config(), adm("translate", "run"))
        assert "обновляются" in text_of(started)
        busy = await press(uow, owner, config(), adm("translate", "run"))
        assert isinstance(busy, Notice) and "уже обновляются" in busy.text
        await drain()
    finally:
        messenger.set_discord(None)
    assert [user for user, _ in sender.sent] == [OWNER]
    assert "Переводы обновлены" in sender.sent[0][1].text
    off = await press(uow, owner, config(auto_translate=False), adm("translate", "run"))
    assert isinstance(off, Notice) and "выключен" in off.text
