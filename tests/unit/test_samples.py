"""The samples' files on disk and the translation of their texts."""

from pathlib import Path

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramBadRequest
from aiogram.methods import GetFile
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate, sample_files, translate
from shop_bot.services.sample_texts import text_of, title_of
from shop_bot.services.samples import page_url, set_texts
from tests.webapp.samples_helpers import add_sample


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token="1:test", mymemory_api_base="https://mm.test/")  # noqa: S106


def test_a_name_never_leaves_the_folder(tmp_path: Path) -> None:
    (tmp_path / "v-1.mp4").write_bytes(b"x")
    (tmp_path.parent / "secret.db").write_bytes(b"x")
    assert sample_files.path_of(tmp_path, "v-1.mp4") == (tmp_path / "v-1.mp4").resolve()
    for bad in ("../secret.db", "..\\secret.db", "", None, "nothing.mp4", "."):
        assert sample_files.path_of(tmp_path, bad) is None, bad


async def test_telegram_refusing_a_big_file_is_too_big(tmp_path: Path) -> None:
    class Refusing(Bot):
        async def download(self, *args, **kwargs):
            raise TelegramBadRequest(GetFile(file_id="x"), "Bad Request: file is too big")

    bot = Refusing("1:test")
    with pytest.raises(sample_files.TooBig):
        await sample_files.download(bot, "x", None, tmp_path, "v-x.mp4")  # no size in the message
    assert list(tmp_path.iterdir()) == []
    await bot.session.close()


def test_the_page_address_keeps_the_mini_apps_own_query() -> None:
    assert page_url("https://games.test") == "https://games.test/next/?p=samples"
    assert page_url("https://g.test/", edit=5) == "https://g.test/next/?p=samples&edit=5"


async def test_changed_texts_are_translated_and_shown_in_the_players_language(
    sessionmaker: async_sessionmaker, config: Settings, tmp_path: Path
) -> None:
    sample_id = await add_sample(sessionmaker, tmp_path, "Старое", titles={"en": "Old"})
    async with sessionmaker() as session:
        uow = Uow(session)
        sample = await uow.samples.get(sample_id)
        assert sample is not None
        set_texts(uow, (sessionmaker, config), sample, "Закат", "Тёплый вечер")
        assert sample.titles == {} and sample.texts == {}  # the old translation is gone at once
        await uow.commit()
    await translate.drain()
    async with sessionmaker() as session:
        sample = await Uow(session).samples.get(sample_id)
        assert sample is not None
        assert title_of(sample, "de") == "de: Закат" and text_of(sample, "ar") == "ar: Тёплый вечер"
        assert title_of(sample, "ru") == "Закат"
    assert ("sample_text", (sample_id,)) in await auto_translate.every_text(sessionmaker)
