import httpx
import pytest
import respx

from shop_bot.config import Settings
from shop_bot.services import translate
from shop_bot.services.i18n import LANGS

MM = "https://mm.test/get"


@pytest.fixture
def config() -> Settings:
    return Settings(bot_token="1:test", mymemory_api_base="https://mm.test/")  # noqa: S106


@pytest.fixture(autouse=True)
def real_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    """These tests talk to MyMemory's API itself, answered by respx."""
    monkeypatch.setattr(translate, "_request", translate.request_mymemory)
    monkeypatch.setattr(translate, "RETRY_PAUSE", 0.0)


def _answer(request: httpx.Request) -> httpx.Response:
    """MyMemory in miniature: «<target>: <text>»; the HTML of the real one is escaped."""
    target = request.url.params["langpair"].split("|")[1]
    text = f"{target}: {request.url.params['q']}"
    return httpx.Response(
        200, json={"responseStatus": 200, "responseData": {"translatedText": text}}
    )


def test_pieces_fit_the_api_limit_in_bytes_and_join_back_to_the_text() -> None:
    text = "Привет, это длинная строка. " * 60 + "\n\nвторой абзац\nтретья строка"
    pieces = translate.split_text(text)
    assert all(len(piece.encode()) <= translate.CHUNK for piece, _ in pieces)
    assert "".join(piece + sep for piece, sep in pieces) == text
    assert (
        pieces[-2:] == [("", "\n"), ("второй абзац\nтретья строка", "")][-2:] or pieces[-1][1] == ""
    )


def test_short_lines_travel_together_and_blank_lines_are_never_sent() -> None:
    assert translate.split_text("a\nb\n\nc") == [("a\nb", "\n"), ("", "\n"), ("c", "")]


def test_a_word_longer_than_the_limit_is_cut_by_bytes() -> None:
    pieces = translate.split_text("я" * 600)
    assert len(pieces) > 1
    assert all(len(piece.encode()) <= translate.CHUNK for piece, _ in pieces)
    assert "".join(piece for piece, _ in pieces) == "я" * 600


@respx.mock
async def test_a_long_text_goes_in_several_requests_each_within_500_bytes(config: Settings) -> None:
    route = respx.get(MM).mock(side_effect=_answer)
    text = "\n".join(f"Строка номер {n}: купи видео и получи подарок." for n in range(40))
    result = await translate.translate_all(text, config=config, langs=["de"])
    assert route.call_count > 1
    assert all(len(call.request.url.params["q"].encode()) <= 500 for call in route.calls)
    assert result["de"]["text"].count("de: ") == route.call_count
    assert result["de"]["text"].count("\n") >= 1


@respx.mock
async def test_one_request_per_language_for_a_short_text(config: Settings) -> None:
    route = respx.get(MM).mock(side_effect=_answer)
    result = await translate.translate_all("Купи видео", config=config)
    assert set(result) == set(LANGS) - {"ru"}
    assert route.call_count == len(LANGS) - 1
    assert result["fr"] == {"text": "fr: Купи видео", "entities": []}


@respx.mock
async def test_placeholders_and_formatting_stay_where_the_words_went(config: Settings) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        # A translation that moves the bold word and keeps the tags.
        q = request.url.params["q"]
        assert "{name}" not in q  # placeholders travel as tags, never as words
        swapped = q.replace("Привет ", "").replace("!", "!")
        return httpx.Response(
            200,
            json={"responseStatus": 200, "responseData": {"translatedText": f"Hallo {swapped}"}},
        )

    respx.get(MM).mock(side_effect=answer)
    source = "Привет {name}, видео!"
    bold = [{"type": "bold", "offset": source.index("видео"), "length": 5}]
    result = await translate.translate_all(source, bold, config=config, langs=["de"])
    out = result["de"]
    assert "{name}" in out["text"]
    entity = out["entities"][0]
    units = out["text"].encode("utf-16-le")
    assert (
        units[entity["offset"] * 2 : (entity["offset"] + entity["length"]) * 2].decode("utf-16-le")
        == "видео"
    )
    assert entity["type"] == "bold"


async def test_premium_emoji_survives_when_the_engine_loses_the_tags(
    config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[str] = []

    async def engine(_c: object, text: str, _s: str, target: str, _e: object) -> str:
        calls.append(text)
        # The first answer has no tags at all; the second (placeholders only) is fine.
        return "no tags here" if len(calls) == 1 else f"{target}: {text}"

    monkeypatch.setattr(translate, "_request", engine)
    emoji = [{"type": "custom_emoji", "offset": 0, "length": 2, "custom_emoji_id": "55"}]
    result = await translate.translate_all("🔥 Огонь", emoji, config=config, langs=["de"])
    assert result["de"]["text"] == "de: 🔥 Огонь"
    assert result["de"]["entities"] == [{**emoji[0], "offset": 4}]


async def test_text_without_letters_is_copied_without_asking(config: Settings) -> None:
    result = await translate.translate_all("🎬 1 / 5", config=config, langs=["de", "fr"])
    assert result == {
        "de": {"text": "🎬 1 / 5", "entities": []},
        "fr": {"text": "🎬 1 / 5", "entities": []},
    }


@respx.mock
async def test_emoji_at_the_edges_are_kept_and_never_sent(config: Settings) -> None:
    route = respx.get(MM).mock(side_effect=_answer)
    result = await translate.translate_all("Папка📁", config=config, langs=["de"])
    assert result["de"]["text"] == "de: Папка📁"
    result = await translate.translate_all("🌐 Язык ", config=config, langs=["de"])
    assert result["de"]["text"] == "🌐 de: Язык "
    assert [call.request.url.params["q"] for call in route.calls] == ["Папка", "Язык"]


@respx.mock
async def test_a_failed_request_is_retried_once(config: Settings) -> None:
    def flaky(request: httpx.Request) -> httpx.Response:
        if not route.called:
            raise httpx.ConnectTimeout("slow")
        return _answer(request)

    route = respx.get(MM).mock(side_effect=flaky)
    result = await translate.translate_all("Привет", config=config, langs=["de"])
    assert route.call_count == 2
    assert result["de"]["text"] == "de: Привет"


@respx.mock
async def test_a_language_that_fails_is_missing_and_the_rest_arrive(config: Settings) -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.params["langpair"].endswith("|de"):
            return httpx.Response(500, text="down")
        return _answer(request)

    respx.get(MM).mock(side_effect=answer)
    result = await translate.translate_all("Привет", config=config, langs=["de", "fr"])
    assert set(result) == {"fr"}


@respx.mock
async def test_nothing_translated_raises_and_the_spent_limit_is_told_apart(
    config: Settings,
) -> None:
    warning = {"responseStatus": 200, "responseData": {"translatedText": "MYMEMORY WARNING: x"}}
    respx.get(MM).mock(return_value=httpx.Response(200, json=warning))
    with pytest.raises(translate.QuotaError):
        await translate.translate_all("Привет", config=config, langs=["de"])
    respx.get(MM).mock(return_value=httpx.Response(500, text="down"))
    with pytest.raises(translate.TranslateError):
        await translate.translate_all("Привет", config=config, langs=["de"])


async def test_switched_off_translates_nothing(config: Settings) -> None:
    off = config.model_copy(update={"auto_translate": False})
    assert await translate.translate_all("Привет", config=off) == {}


def test_empty_api_address_means_the_public_endpoint() -> None:
    config = Settings(bot_token="1:test", mymemory_api_base="")  # noqa: S106
    assert config.mymemory_api_base == "https://api.mymemory.translated.net/"
