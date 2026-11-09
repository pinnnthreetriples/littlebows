import pytest
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import SendPhoto
from aiogram.types import MessageEntity
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.keyboards.callbacks import EditCb
from shop_bot.repos.uow import Uow
from shop_bot.services.entities import utf16_len
from shop_bot.services.i18n import using
from tests.handlers.harness import Chatter


@pytest.mark.parametrize("language", ["ru", "en"])
async def test_editor_rejects_oversized_captcha_text_without_a_stored_photo(
    admin: Chatter, sessionmaker: async_sessionmaker, language: str
) -> None:
    await admin.say("/start")
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("captcha")
        assert screen is not None and screen.photo_file_id is None
        original = screen.text, dict(screen.texts)
        screen_id = screen.id
        user = await Uow(session).users.get(admin.user_id)
        assert user is not None
        user.lang = language
        await session.commit()
    await admin.press_data(EditCb(action="text", screen_id=screen_id).pack())
    await admin.say("А" * 1500)
    assert "1024" in admin.text() and "476" in admin.text()
    assert "✅ Сохранить" not in admin.buttons()
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("captcha")
        assert screen is not None and (screen.text, screen.texts) == original


@pytest.mark.parametrize("language", ["ru", "en"])
async def test_existing_oversized_captcha_caption_is_safe_and_still_unlocks(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    monkeypatch: pytest.MonkeyPatch,
    language: str,
) -> None:
    text = "🎀" * 600
    raw = [MessageEntity(type="bold", offset=0, length=1200).model_dump(exclude_none=True)]
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("captcha")
        assert screen is not None
        if language == "ru":
            screen.text, screen.entities = text, raw
        else:
            screen.texts = {**screen.texts, language: {"text": text, "entities": raw}}
        await session.commit()
    client.language_code = language
    client.auto_captcha = False
    original = client.session.make_request

    async def strict(bot, method, timeout=None):
        if isinstance(method, SendPhoto):
            if utf16_len(method.caption or "") > 1024:
                raise TelegramBadRequest(method=method, message="message caption is too long")
            assert all(
                entity.offset + entity.length <= utf16_len(method.caption or "")
                for entity in method.caption_entities or []
            )
        return await original(bot, method, timeout)

    monkeypatch.setattr(client.session, "make_request", strict)
    await client.say("/start")
    photo = next(call for call in client.session.calls if isinstance(call, SendPhoto))
    assert utf16_len(photo.caption or "") <= 1024
    assert (photo.caption or "").endswith("…")
    await client.say("37294")
    async with sessionmaker() as session:
        assert (await Uow(session).users.get(client.user_id)).captcha_verified


async def test_captcha_editor_accepts_exact_caption_limit(
    admin: Chatter, sessionmaker: async_sessionmaker
) -> None:
    await admin.say("/start")
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("captcha")
        assert screen is not None
        screen_id = screen.id
    await admin.press_data(EditCb(action="text", screen_id=screen_id).pack())
    await admin.say("А" * 1024)
    await admin.press("✅ Сохранить")
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("captcha")
        assert screen is not None
        with using("ru"):
            assert screen.text == "А" * 1024
