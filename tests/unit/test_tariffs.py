"""Tariffs below the handlers: the archive source, the seed, the words in another language."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.content import Setting
from shop_bot.db.models.tariffs import FullAccessTariff, TariffPurchase
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.archive import entries
from shop_bot.services.i18n import using
from shop_bot.services.seed import seed
from shop_bot.services.tariff_texts import description_of, name_of, set_description, set_name
from shop_bot.services.tariffs import for_sale, on_sale
from tests.handlers.harness import USER_ID
from tests.handlers.tariffs.helpers import LINK, LINK_2, buy, know_user, sell
from tests.handlers.video_helpers import LINK as VIDEO_LINK
from tests.handlers.video_helpers import give_links

USER = USER_ID


async def test_five_placeholder_tariffs_are_seeded_once_and_not_on_sale(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        uow = Uow(session)
        tariffs = await uow.tariffs.all()
        assert [t.name for t in tariffs] == [f"Тариф {n}" for n in range(1, 6)]
        assert not any(for_sale(t) for t in tariffs) and await on_sale(uow) == []
        await uow.tariffs.delete(tariffs[0])
        await uow.commit()
        await seed(session)  # a restart: the deleted one does not come back
        assert len(await uow.tariffs.all()) == 4
        assert await session.get(Setting, "tariffs_seeded") is not None


async def test_the_archive_lists_tariff_links_with_the_name_and_joins_the_videos(
    sessionmaker: async_sessionmaker,
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker, USER)
    await give_links(sessionmaker, USER, [VIDEO_LINK])
    await buy(sessionmaker, 1)
    async with sessionmaker() as session:
        found = await entries(Uow(session), USER)
        assert sorted((e.url, e.title) for e in found) == [(VIDEO_LINK, ""), (LINK, "Тариф 1")]
        assert await entries(Uow(session), USER + 1) == []


async def test_a_tariff_bought_twice_is_listed_once_and_survives_its_deletion(
    sessionmaker: async_sessionmaker,
) -> None:
    await sell(sessionmaker, 1)
    await know_user(sessionmaker, USER)
    await buy(sessionmaker, 1)
    await buy(sessionmaker, 1)
    async with sessionmaker() as session:
        uow = Uow(session)
        tariff = await uow.tariffs.get(1)
        assert tariff is not None
        await uow.tariffs.delete(tariff)
        await uow.commit()
        purchases = list((await session.scalars(select(TariffPurchase))).all())
        assert len(purchases) == 2 and all(p.tariff_id is None for p in purchases)
        found = await entries(uow, USER)
        assert [(e.url, e.title) for e in found] == [(LINK, "Тариф 1")]


async def test_the_name_and_description_follow_the_language(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        tariff = await session.get(FullAccessTariff, 1)
        assert tariff is not None
        tariff.names = {"de": "Paket", "en": {"text": "Plan", "manual": True, "src": "x"}}
        tariff.texts = {"de": {"text": "Alles drin", "entities": [], "src": "x"}}
        assert name_of(tariff) == "Тариф 1" and name_of(tariff, "de") == "Paket"
        assert name_of(tariff, "en") == "Plan" and name_of(tariff, "fr") == "Plan"  # via English
        assert description_of(tariff, "de")[0] == "Alles drin"
        assert description_of(tariff, "tr")[0] == tariff.description  # no English text: Russian


async def test_an_own_translation_is_marked_manual_for_the_russian_text_it_was_written_for(
    sessionmaker: async_sessionmaker,
) -> None:
    async with sessionmaker() as session:
        tariff = await session.get(FullAccessTariff, 1)
        assert tariff is not None
        with using("de"):
            set_name(tariff, "Mein Paket")
            set_description(tariff, "Alles", [{"type": "bold", "offset": 0, "length": 5}])
            assert name_of(tariff) == "Mein Paket" and description_of(tariff)[0] == "Alles"
        assert tariff.name == "Тариф 1"  # the Russian text is untouched
        assert tariff.names["de"]["manual"] is True and tariff.texts["de"]["manual"] is True


async def test_a_link_for_another_tariff_is_not_mixed_up(
    sessionmaker: async_sessionmaker,
) -> None:
    await sell(sessionmaker, 1)
    await sell(sessionmaker, 2)
    await know_user(sessionmaker, USER)
    await buy(sessionmaker, 2)
    async with sessionmaker() as session:
        found = await entries(Uow(session), USER)
        assert [(e.url, e.title) for e in found] == [(LINK_2, "Тариф 2")]


async def test_the_retranslate_everything_run_includes_the_tariffs(
    sessionmaker: async_sessionmaker,
) -> None:
    found = await auto_translate.every_text(sessionmaker)
    assert [ref for kind, ref in found if kind == "tariff_name"] == [(n,) for n in range(1, 6)]
    assert [ref for kind, ref in found if kind == "tariff_text"] == [(n,) for n in range(1, 6)]


async def test_an_own_translation_survives_the_automatic_one_until_the_russian_text_changes(
    sessionmaker: async_sessionmaker,
) -> None:
    config = Settings(bot_token="1:test", mymemory_api_base="https://mm.test/")  # noqa: S106
    async with sessionmaker() as session:
        tariff = await session.get(FullAccessTariff, 1)
        assert tariff is not None
        with using("de"):
            set_name(tariff, "Mein Paket")
        await session.commit()
    assert await auto_translate.run_one(sessionmaker, config, "tariff_name", (1,)) == "ok"
    async with sessionmaker() as session:
        tariff = await session.get(FullAccessTariff, 1)
        assert tariff is not None
        assert name_of(tariff, "de") == "Mein Paket" and name_of(tariff, "fr") == "fr: Тариф 1"
        tariff.name = "Новое имя"  # the Russian text changed: the own translation is stale
        await session.commit()
    assert await auto_translate.run_one(sessionmaker, config, "tariff_name", (1,)) == "ok"
    async with sessionmaker() as session:
        tariff = await session.get(FullAccessTariff, 1)
        assert tariff is not None and name_of(tariff, "de") == "de: Новое имя"
