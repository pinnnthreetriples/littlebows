from types import SimpleNamespace

import httpx
import pytest

from shop_bot.services import translate
from shop_bot.services.i18n import LANGS, set_auto_product_text, set_product_text, using


def _product(**texts: dict) -> SimpleNamespace:
    return SimpleNamespace(
        name="Ключ",
        name_entities=[],
        description="Описание\n\nвторой абзац",
        entities=[],
        texts=texts,
        photo_file_id=None,
    )


def test_long_lines_break_at_spaces_and_blank_lines_stay() -> None:
    pieces = translate.split_text("a " * 400 + "\n\nend")
    assert all(len(piece) <= translate.CHUNK for piece in pieces)
    assert pieces[-2:] == ["", "end"]


async def test_fills_every_language_except_the_source_and_the_base() -> None:
    product = _product()
    done, wanted = await translate.fill_translations(
        product, "name", "ru", "https://mm.test/", None
    )
    assert done == wanted == len(LANGS) - 1  # all but Russian
    assert product.texts["de"]["name"] == "de: Ключ"
    assert product.texts["de"]["auto"] == ["name"]
    assert product.texts["de"]["name_entities"] == []


async def test_keeps_blank_lines_of_the_description() -> None:
    product = _product()
    await translate.fill_translations(product, "desc", "ru", "https://mm.test/", None)
    assert product.texts["fr"]["description"] == "fr: Описание\n\nfr: второй абзац"


async def test_never_overwrites_a_hand_written_translation() -> None:
    product = _product(de={"name": "Schlüssel", "name_entities": []})
    await translate.fill_translations(product, "name", "ru", "https://mm.test/", None)
    assert product.texts["de"]["name"] == "Schlüssel"
    assert product.texts["fr"]["name"] == "fr: Ключ"


async def test_a_machine_translation_is_replaced_by_the_next_one() -> None:
    product = _product()
    await translate.fill_translations(product, "name", "ru", "https://mm.test/", None)
    product.name = "Код"
    await translate.fill_translations(product, "name", "ru", "https://mm.test/", None)
    assert product.texts["es"]["name"] == "es: Код"


def test_typing_by_hand_takes_a_part_out_of_the_machine_list() -> None:
    product = _product()
    assert set_auto_product_text(product, "de", "name", "Maschine")
    with using("de"):
        set_product_text(product, "name", "Hand", [])
    assert product.texts["de"]["auto"] == []
    assert not set_auto_product_text(product, "de", "name", "Maschine 2")
    assert product.texts["de"]["name"] == "Hand"


async def test_translating_from_another_language_leaves_the_russian_base() -> None:
    product = _product(en={"name": "Key", "name_entities": []})
    done, wanted = await translate.fill_translations(
        product, "name", "en", "https://mm.test/", None
    )
    assert done == wanted == len(LANGS) - 2
    assert product.name == "Ключ"


async def test_failures_skip_the_language_and_are_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    async def flaky(_c: object, text: str, _s: str, target: str, _e: object) -> str:
        if target == "ar":
            raise translate.TranslateError("quota")
        return text

    monkeypatch.setattr(translate, "_request", flaky)
    product = _product()
    done, wanted = await translate.fill_translations(
        product, "name", "ru", "https://mm.test/", None
    )
    assert (done, wanted) == (len(LANGS) - 2, len(LANGS) - 1)
    assert "ar" not in product.texts


async def test_mymemory_reply_is_parsed_and_quota_warning_refused() -> None:
    def reply(request: httpx.Request) -> httpx.Response:
        text = "MYMEMORY WARNING: x" if request.url.params["q"] == "limit" else "It&#39;s"
        return httpx.Response(
            200, json={"responseStatus": 200, "responseData": {"translatedText": text}}
        )

    async with httpx.AsyncClient(
        base_url="https://mm.test/", transport=httpx.MockTransport(reply)
    ) as client:
        assert await translate.request_mymemory(client, "x", "ru", "en", "a@b.c") == "It's"
        with pytest.raises(translate.TranslateError):
            await translate.request_mymemory(client, "limit", "ru", "en", None)


async def test_without_an_address_nothing_is_translated() -> None:
    product = _product()
    assert await translate.fill_translations(product, "name", "ru", "", None) == (0, 0)
    assert product.texts == {}
