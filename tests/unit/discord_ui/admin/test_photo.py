"""The picture of a screen: the admin sends an image to the bot, the Telegram bot makes the
file_id, a preview asks «Сохранить»."""

import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.exceptions import TelegramBadRequest

from shop_bot.discord_ui import handlers
from shop_bot.discord_ui.admin import photo, runtime
from shop_bot.discord_ui.ctx import Env
from shop_bot.discord_ui.reply import Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    GUEST,
    OWNER,
    TG_MAIN,
    calls,
    config,
    edit,
    labels,
    person,
    press,
    text_of,
)
from tests.unit.discord_ui.test_handlers import dm


class Image:
    def __init__(self, kind: str | None = "image/png", size: int = 100) -> None:
        self.content_type = kind
        self.size = size

    async def read(self) -> bytes:
        return b"png"


def telegram(file_id: str = "NEWPIC") -> SimpleNamespace:
    sent = SimpleNamespace(
        photo=[SimpleNamespace(file_id="small"), SimpleNamespace(file_id=file_id)]
    )
    sent.message_id = 7
    return SimpleNamespace(send_photo=AsyncMock(return_value=sent), delete_message=AsyncMock())


@pytest.fixture(autouse=True)
def forget_waits() -> None:
    photo._waiting.clear()  # noqa: SLF001


async def screen_id(uow: Uow, key: str = "main") -> int:
    screen = await uow.screens.get(key)
    assert screen is not None
    return screen.id


async def test_without_the_telegram_bot_the_picture_is_left_to_telegram(uow: Uow) -> None:
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    reply = await press(uow, owner, config(), edit("photo", sid))
    assert isinstance(reply, Notice) and "Telegram" in reply.text
    assert photo.waiting(OWNER) is None


async def test_the_bot_waits_for_the_image_and_shows_a_preview(uow: Uow) -> None:
    bot = telegram()
    runtime.install(bot, None)
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    ask = await press(uow, owner, config(), edit("photo", sid))
    assert isinstance(ask, Rendered) and "личные сообщения" in ask.text
    assert photo.waiting(OWNER) == sid and edit("cancel", sid) in calls(ask)
    shown = await photo.take(uow, config(), bot, OWNER, [Image()], "ru")
    assert isinstance(shown, Rendered) and shown.text.startswith("Предпросмотр")
    assert shown.photo == "NEWPIC" and edit("save", sid) in calls(shown)
    bot.send_photo.assert_awaited_once()
    assert bot.send_photo.call_args.args[0] == TG_MAIN  # the main admin's chat, then removed
    bot.delete_message.assert_awaited_once_with(TG_MAIN, 7)
    assert photo.waiting(OWNER) is None
    done = await press(uow, owner, config(), edit("save", sid))
    assert text_of(done).startswith("Сохранено")
    assert (await uow.screens.by_id(sid)).photo_file_id == "NEWPIC"  # type: ignore[union-attr]
    again = await press(uow, owner, config(), edit("photo", sid))
    assert "Убрать картинку" in labels(again)
    removed = await press(uow, owner, config(), edit("nophoto", sid))
    assert text_of(removed).startswith("Картинка убрана")
    assert (await uow.screens.by_id(sid)).photo_file_id is None  # type: ignore[union-attr]


async def test_a_message_without_an_image_keeps_the_wait(uow: Uow) -> None:
    bot = telegram()
    runtime.install(bot, None)
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    await press(uow, owner, config(), edit("photo", sid))
    for images in ([], [Image("text/plain")], [Image(None)]):
        reply = await photo.take(uow, config(), bot, OWNER, images, "ru")
        assert isinstance(reply, Notice) and "Жду картинку" in reply.text
    assert photo.waiting(OWNER) == sid
    bot.send_photo.assert_not_awaited()


async def test_a_picture_nobody_asked_for_is_an_ordinary_message(uow: Uow) -> None:
    bot = telegram()
    assert await photo.take(uow, config(), bot, OWNER, [Image()], "ru") is None
    sid = await screen_id(uow)
    photo.wait(OWNER, sid)
    photo._waiting[OWNER] = (sid, time.monotonic() - 1)  # noqa: SLF001
    assert await photo.take(uow, config(), bot, OWNER, [Image()], "ru") is None
    bot.send_photo.assert_not_awaited()


async def test_a_non_admin_who_somehow_waits_is_not_served(uow: Uow) -> None:
    bot = telegram()
    photo.wait(GUEST, await screen_id(uow))
    assert await photo.take(uow, config(), bot, GUEST, [Image()], "ru") is None
    assert photo.waiting(GUEST) is None
    bot.send_photo.assert_not_awaited()


async def test_a_big_image_and_a_refusing_telegram_are_told_plainly(uow: Uow) -> None:
    bot = telegram()
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    photo.wait(OWNER, sid)
    big = await photo.take(uow, config(), bot, OWNER, [Image(size=photo.MAX_BYTES + 1)], "ru")
    assert isinstance(big, Notice) and "10 МБ" in big.text
    refusing = telegram()
    refusing.send_photo.side_effect = TelegramBadRequest(method=SimpleNamespace(), message="bad")
    photo.wait(OWNER, sid)
    reply = await photo.take(uow, config(), refusing, OWNER, [Image()], "ru")
    assert isinstance(reply, Notice) and "Telegram не принял" in reply.text
    photo.wait(OWNER, sid)
    no_bot = await photo.take(uow, config(), None, OWNER, [Image()], "ru")
    assert isinstance(no_bot, Notice) and "недоступен" in no_bot.text
    assert owner is not None


async def test_the_cancel_button_and_any_other_press_end_the_wait(uow: Uow) -> None:
    runtime.install(telegram(), None)
    owner, sid = await person(uow, OWNER), await screen_id(uow)
    await press(uow, owner, config(), edit("photo", sid))
    await press(uow, owner, config(), edit("cancel", sid))
    assert photo.waiting(OWNER) is None


async def test_a_direct_message_with_the_image_reaches_the_preview(sessionmaker) -> None:
    bot = telegram()
    runtime.install(bot, sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        owner = await person(uow, OWNER)
        sid = await screen_id(uow)
        await press(uow, owner, config(), edit("photo", sid))
        await uow.commit()
    message = dm(OWNER)
    message.attachments = [Image()]
    await handlers.handle_dm(message, Env(sessionmaker, config()))
    sent = message.channel.send.call_args.kwargs
    assert sent["embed"] is not None  # the preview is a screen with «Сохранить»
    custom_ids = [getattr(b, "custom_id", None) for b in sent["view"].children]
    assert edit("save", sid) in custom_ids
