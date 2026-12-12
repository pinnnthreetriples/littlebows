"""After a deploy the page loads its new scripts at once: they live under /v/<version>/."""

import base64
import hashlib
import re

from aiohttp.test_utils import TestClient

from shop_bot.webapp import static_files
from shop_bot.webapp.sites import Site

LINKED = re.compile(r'(?:src|href)="([^"]+)"')
IMPORT_MAP = re.compile(r"<script type=\"importmap\">(.*?)</script>", re.DOTALL)


async def test_the_page_links_only_versioned_files(web: TestClient) -> None:
    html = await (await web.get("/")).text()
    prefix = static_files.LEGACY.versioned
    local = [url for url in LINKED.findall(html) if not url.startswith(("https://", "data:"))]
    assert local and all(url.startswith(prefix) for url in local), local
    assert f'"./{prefix}vendor/three.module.min.js"' in html
    for url in local:
        answer = await web.get(f"/{url}")
        assert answer.status == 200, url
        assert "immutable" in answer.headers["Cache-Control"], url


async def test_relative_imports_resolve_under_the_version(web: TestClient) -> None:
    prefix = static_files.LEGACY.versioned
    assert (await web.get(f"/{prefix}js/ui.js")).status == 200
    assert (await web.get(f"/{prefix}vendor/RoundedBoxGeometry.js")).status == 200
    assert (await web.get(f"/{prefix}../index.html")).status in (403, 404)


async def test_the_import_map_keeps_its_csp_hash(web: TestClient) -> None:
    answer = await web.get("/")
    body = IMPORT_MAP.search(await answer.text())
    assert body is not None
    digest = base64.b64encode(hashlib.sha256(body.group(1).encode()).digest()).decode()
    assert f"'sha256-{digest}'" in answer.headers["Content-Security-Policy"]


def test_the_version_follows_the_files(tmp_path) -> None:
    (tmp_path / "js").mkdir()
    (tmp_path / "js" / "app.js").write_text("a", encoding="utf-8")
    (tmp_path / "index.html").write_text("page", encoding="utf-8")
    site = Site(tmp_path)
    first = site.version
    (tmp_path / "index.html").write_text("other page", encoding="utf-8")
    assert Site(tmp_path).version == first  # the page itself is never cached
    (tmp_path / "js" / "app.js").write_text("b", encoding="utf-8")
    assert Site(tmp_path).version != first


async def test_a_missing_versioned_file_is_never_cached(web: TestClient) -> None:
    """Cloudflare keeps what is marked immutable: a 404 so marked would stay for a year, even
    after a deploy brings the file."""
    prefix = static_files.LEGACY.versioned
    old = ("/v/000000000000/js/x.js", "/v/000000000000/js/ui.js", "/w/v/000000000000/x.js")
    for path in (*old, f"/{prefix}js/missing.js"):
        answer = await web.get(path)
        assert answer.status == 404, path
        assert answer.headers["Cache-Control"] == "no-store", path
    found = await web.get(f"/{prefix}js/ui.js")
    again = await web.get(
        f"/{prefix}js/ui.js", headers={"If-Modified-Since": found.headers["Last-Modified"]}
    )
    assert again.status == 304 and "immutable" in again.headers["Cache-Control"]
