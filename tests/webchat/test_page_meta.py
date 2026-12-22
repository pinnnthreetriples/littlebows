"""The page's name and link preview, what it carries so the sign-in waits for nothing, and the page
a person sees at a wrong address."""

import json
import re
from html import unescape

import pytest
from aiogram import Bot
from aiogram.exceptions import TelegramNetworkError
from aiogram.methods import GetMe
from aiohttp.test_utils import TestClient
from pydantic import SecretStr

from shop_bot.config import Settings
from shop_bot.webchat.page import CHECK_PRELOAD, CHECK_SCRIPT, PREFIX, STATIC

PAGE = {"Accept": "text/html,application/xhtml+xml,*/*;q=0.8"}


async def test_the_tab_is_named_and_a_shared_link_has_a_preview(site: TestClient) -> None:
    html = await (await site.get("/w/", headers={"X-Forwarded-Proto": "https"})).text()
    assert "<title>LittleBows</title>" in html
    origin = f"https://{site.host}:{site.port}"
    assert f'<meta property="og:image" content="{origin}{PREFIX}og.jpg">' in html
    assert f'<meta property="og:url" content="{origin}/w/">' in html
    assert "{{" not in html
    image = await site.get(f"{PREFIX}og.jpg")
    assert image.status == 200 and image.content_type == "image/jpeg"


def _carried(html: str) -> dict:
    return json.loads(unescape(re.search(r'<meta name="hello" content="([^"]*)">', html).group(1)))


async def test_the_page_carries_the_greeting_and_names_its_files_ahead(
    site: TestClient, site_config: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    answer = await site.get("/w/")
    html, links = await answer.text(), answer.headers["Link"]
    assert _carried(html) == await (await site.get("/w/api/hello")).json()
    for script in STATIC.glob("*.js"):  # one missed would be found only after the others ran
        assert f'href="{PREFIX}{script.name}"' in html or f'src="{PREFIX}{script.name}"' in html
        assert f"<{PREFIX}{script.name}>; rel=preload; as=script; crossorigin" in links
    assert CHECK_SCRIPT not in html and CHECK_SCRIPT not in links  # the check is off
    monkeypatch.setattr(site_config, "turnstile_site_key", "site-key")
    monkeypatch.setattr(site_config, "turnstile_secret", SecretStr("secret"))
    answer = await site.get("/w/")
    html = await answer.text()
    assert _carried(html)["check"] == "site-key" and CHECK_PRELOAD in html
    assert CHECK_SCRIPT in answer.headers["Link"] and "secret" not in html


async def test_the_page_opens_without_telegram(
    site: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def down(_bot: Bot) -> None:
        raise TelegramNetworkError(GetMe(), "down")

    monkeypatch.setattr(Bot, "me", down)
    answer = await site.get("/w/")
    assert answer.status == 200 and _carried(await answer.text())["bot"] == ""


async def test_a_wrong_address_shows_a_page_with_a_way_back(site: TestClient) -> None:
    for path in ("/w/nope", "/nope", "/w/deep/er"):
        answer = await site.get(path, headers=PAGE)
        assert answer.status == 404 and answer.content_type == "text/html"
        html = await answer.text()
        assert "Страница не найдена" in html and 'href="/w/"' in html
        assert f'href="{PREFIX}chat.css"' in html
        assert "script-src" in answer.headers["Content-Security-Policy"]


async def test_machines_still_get_a_plain_404(site: TestClient) -> None:
    for path in ("/w/api/nope", f"{PREFIX}nope.js", "/w/emoji/v2/anim/zz.webp", "/api/nope"):
        answer = await site.get(path, headers=PAGE)
        assert answer.status in {401, 404} and answer.content_type != "text/html", path
    plain = await site.get("/w/nope", headers={"Accept": "application/json"})
    assert plain.status == 404 and plain.content_type != "text/html"


async def test_the_pages_are_not_served_as_files(site: TestClient) -> None:
    for name in ("index.html", "404.html"):
        assert (await site.get(f"{PREFIX}{name}")).status == 404
