"""The page's name and link preview, and the page a person sees at a wrong address."""

from aiohttp.test_utils import TestClient

from shop_bot.webchat.page import PREFIX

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
