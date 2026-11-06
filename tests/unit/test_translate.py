import httpx
import pytest

from shop_bot.services import translate


def test_long_lines_break_at_spaces_and_blank_lines_stay() -> None:
    pieces = translate.split_text("a " * 400 + "\n\nend")
    assert all(len(piece) <= translate.CHUNK for piece in pieces)
    assert pieces[-2:] == ["", "end"]


async def test_keeps_blank_lines_of_a_text() -> None:
    async with httpx.AsyncClient(base_url="https://mm.test/") as client:
        out = await translate.translate(client, "Описание\n\nвторой абзац", "ru", "fr")
    assert out == "fr: Описание\n\nfr: второй абзац"


async def test_failures_reach_the_caller(monkeypatch: pytest.MonkeyPatch) -> None:
    async def refused(_c: object, _text: str, _s: str, _target: str, _e: object) -> str:
        raise translate.TranslateError("quota")

    monkeypatch.setattr(translate, "_request", refused)
    async with httpx.AsyncClient(base_url="https://mm.test/") as client:
        with pytest.raises(translate.TranslateError):
            await translate.translate(client, "x", "ru", "ar")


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
