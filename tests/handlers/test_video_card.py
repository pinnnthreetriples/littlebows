"""The card over «🎬 Купить видео»: uploaded ahead by the background job, so a buyer's screen goes
by its file id; the owner's numbers on it; the owner's own picture and a long text win over it."""

from typing import Any

import pytest
from aiogram import Bot
from aiogram.types import BufferedInputFile
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import uploads, video_card
from shop_bot.services.cards.videos import VideoCard
from shop_bot.services.i18n import using
from tests.handlers.harness import ADMIN_ID, Chatter
from tests.handlers.test_video_menu import _menu, _stock

SCREEN_CALLS = {"SendPhoto", "EditMessageMedia", "SendMessage", "EditMessageText"}


def _calls(client: Chatter, name: str) -> list[Any]:
    return [c for c in client.session.calls if type(c).__name__ == name]


def _last_screen(client: Chatter) -> Any:
    return [c for c in client.session.calls if type(c).__name__ in SCREEN_CALLS][-1]


async def _catalog(client: Chatter, maker: async_sessionmaker) -> Any:
    await _stock(maker)
    await _menu(client)
    await client.press("Обычное видео")
    return _last_screen(client)


async def _warm(maker: async_sessionmaker, bot: Bot, config: Settings) -> None:
    async with maker() as session:
        await video_card.warm(Uow(session), bot, config)


async def _set(maker: async_sessionmaker, **values: str) -> None:
    async with maker() as session:
        for key, value in values.items():
            await Uow(session).settings.set(key, value)
        await session.commit()


async def test_a_warmed_card_goes_by_its_file_id(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _warm(sessionmaker, bot, config)
    upload = _calls(client, "SendPhoto")[-1]
    assert upload.chat_id == ADMIN_ID and upload.disable_notification
    assert _calls(client, "DeleteMessage")[-1].chat_id == ADMIN_ID
    uploads.forget_all()  # as after a restart: the id is read from the database
    call = await _catalog(client, sessionmaker)
    assert type(call).__name__ == "SendPhoto" and call.photo == "p"
    assert call.caption.startswith("🎬 Купить видео")


async def test_a_card_not_warmed_yet_is_uploaded_with_the_screen(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    call = await _catalog(client, sessionmaker)
    assert isinstance(call.photo, BufferedInputFile) and call.photo.data == b"png"


async def test_warming_uploads_once_per_language(
    client: Chatter, sessionmaker: async_sessionmaker, bot: Bot, config: Settings
) -> None:
    await _warm(sessionmaker, bot, config)
    await _warm(sessionmaker, bot, config)
    assert len(_calls(client, "SendPhoto")) == 1  # Russian only: nobody chose a language yet
    await _set(sessionmaker, video_bought_today="17")
    await _warm(sessionmaker, bot, config)
    assert len(_calls(client, "SendPhoto")) == 2  # a new number, a new picture


async def test_a_failed_upload_is_not_tried_every_tick(
    client: Chatter,
    sessionmaker: async_sessionmaker,
    bot: Bot,
    config: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken(_card: VideoCard) -> bytes:
        raise OSError("no font")

    monkeypatch.setattr(video_card, "render", broken)
    await _warm(sessionmaker, bot, config)
    await _warm(sessionmaker, bot, config)
    assert _calls(client, "SendPhoto") == []
    call = await _catalog(client, sessionmaker)  # and the screen goes as text
    assert type(call).__name__ in {"SendMessage", "EditMessageText"}


async def test_the_card_shows_the_owners_numbers(sessionmaker: async_sessionmaker) -> None:
    await _set(sessionmaker, video_bought_today="14", video_in_stock="5876", video_price_stars="60")
    async with sessionmaker() as session:
        with using("ru"):
            card = await video_card.video_card(Uow(session))
        with using("ar"):  # the fonts have no Arabic letters: the card is in English
            arabic = await video_card.video_card(Uow(session))
    assert card.today == "14" and card.tiles == (("В наличии", "5 876"),)
    assert card.subtitle == "60 Stars за видео · без повторов"
    assert arabic.today_label == "Bought today"


async def test_the_owners_own_picture_stays(
    client: Chatter, sessionmaker: async_sessionmaker
) -> None:
    async with sessionmaker() as session:
        screen = await Uow(session).screens.get("videos_regular")
        assert screen is not None
        screen.photo_file_id = "owner-photo"
        await session.commit()
    call = await _catalog(client, sessionmaker)
    assert call.photo == "owner-photo"


async def test_a_text_too_long_for_a_caption_goes_without_the_card(
    client: Chatter, sessionmaker: async_sessionmaker, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(video_card, "CAPTION_LIMIT", 10)
    call = await _catalog(client, sessionmaker)
    assert type(call).__name__ in {"SendMessage", "EditMessageText"}
