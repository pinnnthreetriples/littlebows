import json

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate, translate
from shop_bot.services.i18n import is_manual, set_screen_body, source_hash, using
from shop_bot.services.notices import rules


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token="1:test", mymemory_api_base="https://mm.test/")  # noqa: S106


@pytest.fixture(autouse=True)
def no_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(translate, "RETRY_PAUSE", 0.0)


async def _main(maker: async_sessionmaker):
    async with maker() as session:
        screen = await Uow(session).screens.get("main")
        assert screen is not None
        return screen


async def _set_russian(maker: async_sessionmaker, text: str) -> None:
    async with maker() as session:
        uow = Uow(session)
        screen = await uow.screens.get("main")
        assert screen is not None
        screen.text, screen.entities = text, []
        await uow.commit()


async def test_a_screen_gets_every_language_with_the_hash_of_its_source(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _set_russian(sessionmaker, "Привет, {name}")
    screen = await _main(sessionmaker)
    assert await auto_translate.run_one(sessionmaker, config, "screen", (screen.id,)) == "ok"
    texts = (await _main(sessionmaker)).texts
    assert set(texts) == {"en", "de", "fr", "es", "it", "pt", "pl", "nl", "uk", "tr", "ar"}
    assert texts["de"]["text"] == "de: Привет, {name}"  # the placeholder is intact
    assert texts["de"]["src"] == source_hash("Привет, {name}", [])
    assert not is_manual(texts["de"], texts["de"]["src"])


async def test_an_own_translation_stays_until_the_russian_text_changes(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _set_russian(sessionmaker, "Первый текст")
    screen = await _main(sessionmaker)
    async with sessionmaker() as session:
        uow = Uow(session)
        mine = await uow.screens.get("main")
        assert mine is not None
        with using("de"):
            set_screen_body(mine, "Mein Text", [])
        await uow.commit()
    await auto_translate.run_one(sessionmaker, config, "screen", (screen.id,))
    texts = (await _main(sessionmaker)).texts
    assert texts["de"]["text"] == "Mein Text"  # the Russian text is the same: kept
    assert texts["fr"]["text"] == "fr: Первый текст"
    await _set_russian(sessionmaker, "Второй текст")
    await auto_translate.run_one(sessionmaker, config, "screen", (screen.id,))
    assert (await _main(sessionmaker)).texts["de"]["text"] == "de: Второй текст"


async def test_a_translation_for_an_outdated_russian_text_is_not_stored(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    await _set_russian(sessionmaker, "Старый текст")
    screen = await _main(sessionmaker)
    shipped = screen.texts["de"]
    real = translate.translate_all

    async def slow(text, entities=None, **kwargs):
        result = await real(text, entities, **kwargs)
        await _set_russian(sessionmaker, "Новый текст")  # the owner saved again meanwhile
        return result

    monkeypatch.setattr(auto_translate, "translate_all", slow)
    await auto_translate.run_one(sessionmaker, config, "screen", (screen.id,))
    assert (await _main(sessionmaker)).texts["de"] == shipped


async def test_a_failing_engine_changes_nothing_and_raises_nothing(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def down(*_args: object) -> str:
        raise translate.TranslateError("down")

    monkeypatch.setattr(translate, "_request", down)
    screen = await _main(sessionmaker)
    before = dict(screen.texts)
    assert await auto_translate.run_one(sessionmaker, config, "screen", (screen.id,)) == "failed"
    assert (await _main(sessionmaker)).texts == before


async def test_queue_waits_for_the_commit(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    await _set_russian(sessionmaker, "Текст до коммита")
    screen = await _main(sessionmaker)
    shipped = screen.texts["de"]
    async with sessionmaker() as session:
        uow = Uow(session)
        assert auto_translate.queue(uow, sessionmaker, config, "screen", screen.id)
        await translate.drain()
        assert (await _main(sessionmaker)).texts["de"] == shipped  # nothing yet
        await uow.commit()
    await translate.drain()
    assert (await _main(sessionmaker)).texts["de"]["text"] == "de: Текст до коммита"


async def test_switched_off_queues_nothing(sessionmaker: async_sessionmaker) -> None:
    off = Settings(bot_token="1:test", auto_translate=False)  # noqa: S106
    async with sessionmaker() as session:
        assert not auto_translate.queue(Uow(session), sessionmaker, off, "screen", 1)


async def test_a_button_label_is_translated_as_a_plain_string(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    button = (await _main(sessionmaker)).buttons[0]
    assert await auto_translate.run_one(sessionmaker, config, "button", (button.id,)) == "ok"
    async with sessionmaker() as session:
        saved = await Uow(session).screens.button(button.id)
    assert saved is not None
    assert saved.texts["de"] == f"de: {button.text}"


async def test_notice_lines_keep_their_placeholders(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        notice = await rules.create(uow)
        await uow.commit()
        notice_id = notice.id
    ref = (notice_id, "code_line")
    assert await auto_translate.run_one(sessionmaker, config, "line", ref) == "ok"
    async with sessionmaker() as session:
        saved = await Uow(session).notices.get(notice_id)
    assert saved is not None
    assert saved.line_texts["de"]["code_line"]["text"] == "de: 🎟 Ваш промокод: {code}"


async def test_profile_captions_are_translated_and_the_own_one_is_kept(
    sessionmaker: async_sessionmaker, config: Settings
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.settings.set("label_name@fr", "Prénom :")
        await uow.settings.set("label_name@fr_manual", source_hash("Имя:", []))
        await uow.commit()
    await auto_translate.run_one(sessionmaker, config, "label", ("label_name",))
    async with sessionmaker() as session:
        settings = Uow(session).settings
        assert await settings.get("label_name@de") == "de: Имя:"
        assert json.loads(await settings.get("label_name@de_entities")) == []
        assert await settings.get("label_name@fr") == "Prénom :"


async def test_translate_everything_again_reports_and_stops_when_the_limit_is_spent(
    sessionmaker: async_sessionmaker, config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    report = await auto_translate.retranslate_all(sessionmaker, config)
    assert report.done > 10 and report.failed == 0 and not report.stopped
    assert "Переводы обновлены" in report.text()

    async def spent(*_args: object) -> str:
        raise translate.QuotaError("limit")

    translate.clear_cache()
    monkeypatch.setattr(translate, "_request", spent)
    stopped = await auto_translate.retranslate_all(sessionmaker, config)
    assert stopped.stopped and stopped.done == 0
    assert "MYMEMORY_EMAIL" in stopped.text()
