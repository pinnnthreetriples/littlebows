"""A multipage site: a <base> to the versioned address, a CSP on every page, a list of extensions."""

import base64
import hashlib
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from shop_bot.webapp import static_files
from shop_bot.webapp.sites import Site

SCRIPT = "window.ready = 1;"
HOME = "<!doctype html><html><head><title>Home</title></head><body><iframe src='wheel.html'>"
WHEEL = f"<html><head lang='x'><script>{SCRIPT}</script></head><body></body></html>"


@pytest.fixture
def tree(tmp_path: Path) -> Path:
    root = tmp_path / "site"
    (root / "wheel").mkdir(parents=True)
    (root / "index.html").write_text(HOME, encoding="utf-8")
    (root / "wheel.html").write_text(WHEEL, encoding="utf-8")
    (root / "wheel" / "wheel.js").write_text("export {}", encoding="utf-8")
    (root / "wheel" / "sprite.webp").write_bytes(b"RIFF")
    (root / "wheel" / "data.json").write_text("{}", encoding="utf-8")
    (root / "wheel" / "tool.py").write_text("SECRET = 1", encoding="utf-8")
    (root / "NOTES.md").write_text("notes", encoding="utf-8")
    (root / ".env").write_text("TOKEN=1", encoding="utf-8")
    (root / ".hidden.js").write_text("1", encoding="utf-8")
    (tmp_path / "outside.js").write_text("secret", encoding="utf-8")
    return root


@pytest.fixture
def site(tree: Path) -> Site:
    return Site(tree, "", multipage=True)


@pytest.fixture
async def client(site: Site) -> AsyncIterator[TestClient]:
    app = web.Application()
    static_files.mount(app, site)
    app.on_response_prepare.append(static_files.add_headers)
    async with TestClient(TestServer(app)) as test:
        yield test


async def test_the_base_is_the_first_tag_of_every_page(client: TestClient, site: Site) -> None:
    base = f'<base href="/{site.versioned}">'
    home = await (await client.get("/")).text()
    assert home.startswith(f"<!doctype html><html><head>{base}<title>")
    wheel = await (await client.get("/wheel.html")).text()
    assert f"<head lang='x'>{base}<script>" in wheel
    assert await (await client.get("/index.html")).text() == home
    versioned = await (await client.get(f"/{site.versioned}wheel.html")).text()
    assert versioned == wheel


async def test_every_page_has_its_csp_with_the_inline_hashes(
    client: TestClient, site: Site
) -> None:
    for path in ("/", "/wheel.html", f"/{site.versioned}wheel.html"):
        policy = (await client.get(path)).headers["Content-Security-Policy"]
        assert "base-uri 'self'" in policy and "'none'" not in policy.split("base-uri")[1]
        assert "'unsafe-inline'" not in policy.split("script-src")[1].split(";")[0]
    digest = base64.b64encode(hashlib.sha256(SCRIPT.encode()).digest()).decode()
    wheel = await client.get("/wheel.html")
    assert f"'sha256-{digest}'" in wheel.headers["Content-Security-Policy"]
    home = await client.get("/")
    assert f"'sha256-{digest}'" not in home.headers["Content-Security-Policy"]


async def test_the_page_is_never_cached_and_the_versioned_files_always(
    client: TestClient, site: Site
) -> None:
    prefix = site.versioned
    for path in ("/", "/wheel.html", "/index.html"):
        assert (await client.get(path)).headers["Cache-Control"] == "no-cache", path
    for path in (f"{prefix}wheel/wheel.js", f"{prefix}wheel.html", f"{prefix}wheel/sprite.webp"):
        answer = await client.get(f"/{path}")
        assert answer.status == 200, path
        assert "immutable" in answer.headers["Cache-Control"], path
    assert answer.headers["Content-Type"] == "image/webp"
    assert answer.headers["X-Content-Type-Options"] == "nosniff"
    script = await client.get(f"/{prefix}wheel/wheel.js")
    assert script.headers["Content-Type"].startswith(("text/javascript", "application/javascript"))
    assert (await client.get(f"/{prefix}wheel/data.json")).status == 200


async def test_the_version_follows_the_pages_too(tree: Path) -> None:
    first = Site(tree, "", multipage=True).version
    (tree / "wheel.html").write_text(WHEEL + "<!-- edit -->", encoding="utf-8")
    assert Site(tree, "", multipage=True).version != first


async def test_only_listed_extensions_are_served(client: TestClient, site: Site) -> None:
    prefix = site.versioned
    for name in ("wheel/tool.py", "NOTES.md", ".env", ".hidden.js"):
        for path in (f"/{name}", f"/{prefix}{name}"):
            assert (await client.get(path)).status == 404, path
    assert (await client.get("/wheel/tool.py")).headers["Cache-Control"] == "no-cache"
    assert (await client.get("/wheel/wheel.js")).status == 200


async def test_traversal_is_refused(client: TestClient, site: Site) -> None:
    prefix = site.versioned
    for path in (
        "/../outside.js",
        "/%2e%2e/outside.js",
        "/wheel/../../outside.js",
        f"/{prefix}../outside.js",
        f"/{prefix}%2e%2e%2foutside.js",
        "/wheel/%00.js",
    ):
        assert (await client.get(path)).status in (403, 404), path
        assert "secret" not in await (await client.get(path)).text(), path


async def test_a_missing_versioned_file_is_never_cached(client: TestClient, site: Site) -> None:
    for path in ("/v/000000000000/wheel.html", f"/{site.versioned}wheel/none.js"):
        answer = await client.get(path)
        assert answer.status == 404 and answer.headers["Cache-Control"] == "no-store", path


async def test_a_prefixed_site_puts_its_prefix_into_the_base(tree: Path) -> None:
    app = web.Application()
    site = Site(tree, "new/", multipage=True)
    static_files.mount(app, site)
    app.on_response_prepare.append(static_files.add_headers)
    async with TestClient(TestServer(app)) as test:
        home = await (await test.get("/new/")).text()
        assert f'<head><base href="/new/{site.versioned}">' in home
        assert (
            "immutable"
            in (await test.get(f"/new/{site.versioned}wheel.html")).headers["Cache-Control"]
        )


async def test_a_page_without_a_head_still_starts_with_the_base(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<p>hi</p>", encoding="utf-8")
    assert Site(tmp_path, "", multipage=True).page().startswith("<base href=")


def test_the_new_tree_takes_the_root_once_it_exists(
    monkeypatch: pytest.MonkeyPatch, tree: Path
) -> None:
    assert [site.multipage for site in static_files.default_sites()] == [False, False]
    monkeypatch.setattr(static_files, "NEW_ROOT", tree)
    new, legacy = static_files.default_sites()
    assert (new.prefix, new.multipage) == ("", True)
    assert (legacy.prefix, legacy.multipage) == ("legacy/", False)


async def test_mounting_the_new_tree_keeps_legacy_under_its_prefix(
    monkeypatch: pytest.MonkeyPatch, tree: Path
) -> None:
    monkeypatch.setattr(static_files, "NEW_ROOT", tree)
    app = web.Application()
    static_files.mount(app)
    app.on_response_prepare.append(static_files.add_headers)
    async with TestClient(TestServer(app)) as test:
        assert "<base href=" in await (await test.get("/")).text()
        legacy = await test.get("/legacy/")
        assert legacy.status == 200 and "<base href=" not in await legacy.text()
        assert "base-uri 'none'" in legacy.headers["Content-Security-Policy"]
