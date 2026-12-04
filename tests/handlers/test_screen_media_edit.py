"""The «🖼 Медиа» panel of the screen editor: a photo, a GIF or a video above a screen's text."""

from typing import Any

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.db.models.content import Screen
from shop_bot.repos.uow import Uow
from tests.handlers.harness import ADMIN_ID, Chatter

MB = 1024 * 1024


async def _main(maker: async_sessionmaker) -> Screen:
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


async def _change(maker: async_sessionmaker, **fields: Any) -> None:
    async with maker() as session:
        uow = Uow(session)
        screen = await uow.screens.get("main")
        assert screen is not None
        for name, value in fields.items():
            setattr(screen, name, value)
        await uow.commit()


def _media(screen: Screen) -> tuple[str | None, str, bool, bool]:
    return (
        screen.photo_file_id,
        screen.media_kind,
        screen.media_spoiler,
        screen.media_caption_above,
    )


def _called(chatter: Chatter, name: str) -> list[Any]:
    return [c for c in chatter.session.calls if type(c).__name__ == name]


def _notes(chatter: Chatter) -> list[str]:
    return [c.text or "" for c in _called(chatter, "SendMessage")]


async def _panel(admin: Chatter) -> None:
    await admin.say("/start")
    await admin.press("🖼 Медиа")


async def _save(admin: Chatter) -> None:
    assert admin.text().startswith("Предпросмотр")
    await admin.press("✅ Сохранить")


async def test_a_photo_is_previewed_then_saved(admin: Chatter, sessionmaker) -> None:
    await _panel(admin)
    assert "Медиа: нет." in admin.text() and "Подпись:" in admin.text()
    await admin.send_photo("photo-1")
    assert admin.last is not None and admin.last.photo
    await _save(admin)
    assert _media(await _main(sessionmaker)) == ("photo-1", "photo", False, False)


async def test_a_gif_sent_from_telegram_is_an_animation(admin: Chatter, sessionmaker) -> None:
    await _panel(admin)
    await admin.send_animation("gif-1", size=3 * MB)
    assert admin.last is not None and admin.last.animation
    assert _media(await _main(sessionmaker))[0] is None  # nothing is saved before «Сохранить»
    await _save(admin)
    assert _media(await _main(sessionmaker)) == ("gif-1", "animation", False, False)


async def test_a_video_is_saved(admin: Chatter, sessionmaker) -> None:
    await _panel(admin)
    await admin.send_video("video-1")
    assert admin.last is not None and admin.last.video
    await _save(admin)
    assert _media(await _main(sessionmaker)) == ("video-1", "video", False, False)


async def test_a_gif_file_is_uploaded_to_the_admin_to_get_its_id(
    admin: Chatter, sessionmaker
) -> None:
    await _panel(admin)
    await admin.send_document("fun.gif", "image/gif", size=MB)
    (upload,) = _called(admin, "SendAnimation")
    assert upload.chat_id == ADMIN_ID and upload.disable_notification is True
    assert upload.animation.data == b"file" and upload.animation.filename == "fun.gif"
    assert len(_called(admin, "DeleteMessage")) >= 2  # the typed file and the copy are removed
    await _save(admin)
    assert _media(await _main(sessionmaker))[1:] == ("animation", False, False)


@pytest.mark.parametrize("name", ["clip.mp4", "clip.webm", "clip.mov"])
async def test_video_files_are_uploaded_as_video(admin: Chatter, sessionmaker, name: str) -> None:
    await _panel(admin)
    await admin.send_document(name, size=MB)
    (upload,) = _called(admin, "SendVideo")
    assert upload.chat_id == ADMIN_ID
    await _save(admin)
    assert (await _main(sessionmaker)).media_kind == "video"


async def test_the_10_mb_limit_is_checked_before_downloading(admin: Chatter, sessionmaker) -> None:
    await _panel(admin)
    await admin.send_video("big", size=10 * MB + 1)
    await admin.send_document("big.mp4", size=11 * MB)
    assert _notes(admin).count("Файл больше 10 МБ.\nПопробуйте ещё раз или нажмите «Отмена».") == 2
    assert not _called(admin, "GetFile") and not _called(admin, "SendVideo")
    await admin.send_video("ok", size=10 * MB)  # the wait goes on: the next file is taken
    assert admin.text().startswith("Предпросмотр")


async def test_a_file_that_is_not_media_is_refused(admin: Chatter, sessionmaker) -> None:
    await _panel(admin)
    await admin.send_document("price.pdf", "application/pdf", size=MB)
    await admin.send_document("photo.jpg", "image/jpeg", size=MB)
    refused = [n for n in _notes(admin) if n.startswith("Нужно фото, GIF или видео (до 10 МБ).")]
    assert len(refused) == 2 and not _called(admin, "GetFile")
    assert (await _main(sessionmaker)).photo_file_id is None


async def test_a_text_that_does_not_fit_under_media_is_refused(
    admin: Chatter, sessionmaker
) -> None:
    await _change(sessionmaker, text="а" * 1100)
    await _panel(admin)
    await admin.send_video("video-1")
    assert any(
        "С медиа текст экрана не поместится" in n and "Сократите на 76" in n for n in _notes(admin)
    )
    assert (await _main(sessionmaker)).photo_file_id is None


async def test_a_translation_longer_than_a_caption_gets_a_warning(
    admin: Chatter, sessionmaker
) -> None:
    long = {"text": "я" * 1100, "entities": []}
    await _change(sessionmaker, texts={"de": long})
    await _panel(admin)
    assert "⚠️" in admin.text() and "Deutsch (1100)" in admin.text()
    await admin.send_animation("gif-1")
    assert any("⚠️" in n and "Deutsch" in n for n in _notes(admin))
    preview = _called(admin, "EditMessageMedia")[-1]  # a warning, not a refusal
    assert type(preview.media).__name__ == "InputMediaAnimation"
    assert preview.media.caption.startswith("Предпросмотр")


async def test_the_panel_shows_the_state_and_the_toggles_flip_it(
    admin: Chatter, sessionmaker
) -> None:
    await _change(sessionmaker, photo_file_id="gif-1", media_kind="animation", text="Привет")
    await _panel(admin)
    assert "Медиа: GIF." in admin.text() and "Подпись: 6 из 1024." in admin.text()
    assert "Текст под медиа." in admin.text()
    await admin.press("🙈 Спойлер: выкл")
    assert "🙈 Спойлер: вкл" in admin.buttons() and "спойлер" in admin.text()
    await admin.press("⬆️ Текст над медиа")
    assert "⬇️ Текст под медиа" in admin.buttons() and "Текст над медиа." in admin.text()
    assert _media(await _main(sessionmaker)) == ("gif-1", "animation", True, True)
    await admin.press("🙈 Спойлер: вкл")
    await admin.press("⬇️ Текст под медиа")
    assert _media(await _main(sessionmaker)) == ("gif-1", "animation", False, False)


async def test_a_screen_without_text_has_no_position_toggle(admin: Chatter, sessionmaker) -> None:
    await _change(sessionmaker, photo_file_id="p", text="")
    await _panel(admin)
    assert "🙈 Спойлер: выкл" in admin.buttons()
    assert not [b for b in admin.buttons() if b.startswith(("⬆️", "⬇️"))]


async def test_the_client_gets_the_media_with_the_flags(
    admin: Chatter, client: Chatter, sessionmaker
) -> None:
    await _change(
        sessionmaker,
        photo_file_id="vid",
        media_kind="video",
        media_spoiler=True,
        media_caption_above=True,
    )
    await client.say("/start")
    sent = _called(client, "SendVideo")[-1]
    assert (sent.video, sent.has_spoiler, sent.show_caption_above_media) == ("vid", True, True)
    assert sent.parse_mode is None and sent.caption


async def test_replacing_the_media_keeps_the_spoiler_and_the_text_position(
    admin: Chatter, sessionmaker
) -> None:
    await _change(sessionmaker, photo_file_id="old", media_spoiler=True, media_caption_above=True)
    await _panel(admin)
    await admin.send_video("new")
    await _save(admin)
    assert _media(await _main(sessionmaker)) == ("new", "video", True, True)


async def test_removing_the_media_resets_the_view_and_the_flags(
    admin: Chatter, sessionmaker
) -> None:
    await _change(
        sessionmaker,
        photo_file_id="gif",
        media_kind="animation",
        media_spoiler=True,
        media_caption_above=True,
    )
    await _panel(admin)
    await admin.press("🗑 Убрать медиа")
    assert _media(await _main(sessionmaker)) == (None, "photo", False, False)


async def test_cancel_in_the_preview_keeps_the_old_media(admin: Chatter, sessionmaker) -> None:
    await _change(sessionmaker, photo_file_id="old", media_kind="photo")
    await _panel(admin)
    await admin.send_animation("gif-1")
    await admin.press("✖️ Отмена")
    assert _media(await _main(sessionmaker)) == ("old", "photo", False, False)


async def test_undo_brings_back_the_previous_kind_and_flags(admin: Chatter, sessionmaker) -> None:
    await _change(sessionmaker, photo_file_id="old", media_spoiler=True, media_caption_above=True)
    await _panel(admin)
    await admin.send_animation("gif-1")
    await _save(admin)
    assert (await _main(sessionmaker)).media_kind == "animation"
    await admin.press("⚙️ Ещё")
    assert "Медиа: GIF" in admin.text()
    await admin.press("↩️ Вернуть прошлую версию")
    assert _media(await _main(sessionmaker)) == ("old", "photo", True, True)


async def test_a_second_toggle_press_after_the_media_is_gone_is_refused(
    admin: Chatter, sessionmaker
) -> None:
    await _change(sessionmaker, photo_file_id="gif", media_kind="animation")
    await _panel(admin)
    spoiler = admin.callback_for("🙈 Спойлер")
    await admin.press("🗑 Убрать медиа")
    await admin.press_data(spoiler)  # a stale button of the old panel
    assert "Сначала пришлите медиа." in admin.alerts()
    assert (await _main(sessionmaker)).media_spoiler is False
