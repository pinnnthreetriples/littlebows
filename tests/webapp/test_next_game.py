"""The new games Mini App at /next/: the entry page, the build's own page and files, the caching,
and that the committed build is the bot's one (no demo)."""

import re

from aiohttp.test_utils import TestClient

from shop_bot.webapp import next_game

PAGE = f"/next/v/{next_game.VERSION}/index.html"
LINKED = re.compile(r'(?:src|href)="\./(assets/[^"]+)"')


async def test_the_entry_moves_to_the_versioned_page_keeping_telegrams_data(
    web: TestClient,
) -> None:
    for path in ("/next", "/next/"):
        response = await web.get(path)
        html = await response.text()
        assert response.status == 200
        assert f'location.replace("{PAGE}" + location.search + location.hash)' in html
        assert "sha256-" in response.headers["Content-Security-Policy"]
        assert response.headers["Cache-Control"] == "no-cache"


async def test_the_page_and_every_file_it_links_are_served_and_kept(web: TestClient) -> None:
    response = await web.get(PAGE)
    html = await response.text()
    assert response.status == 200
    assert response.headers["Cache-Control"] == "no-cache"
    assert "connect-src 'self' data: blob:" in response.headers["Content-Security-Policy"]
    assert (
        "frame-ancestors 'self' https://web.telegram.org"
        in (response.headers["Content-Security-Policy"])
    )
    linked = LINKED.findall(html)
    assert any(name.startswith("assets/main-") for name in linked)
    for name in linked:
        asset = await web.get(f"/next/v/{next_game.VERSION}/{name}")
        assert asset.status == 200, name
        assert asset.headers["Cache-Control"] == "public, max-age=31536000, immutable"


async def test_the_pictures_and_fonts_have_their_types(web: TestClient) -> None:
    root = next_game.NEXT / "assets"
    for suffix, kind in ((".webp", "image/webp"), (".woff2", "font/woff2")):
        found = next(p for p in root.rglob(f"*{suffix}"))
        name = found.relative_to(root).as_posix()
        response = await web.get(f"/next/v/{next_game.VERSION}/assets/{name}")
        assert response.headers["Content-Type"] == kind


async def test_the_scripts_go_out_packed_when_the_phone_accepts_it(web: TestClient) -> None:
    root = next_game.NEXT / "assets"
    main = next(root.glob("main-*.js")).name
    url = f"/next/v/{next_game.VERSION}/assets/{main}"
    for accepted, encoding in (("br, gzip", "br"), ("gzip", "gzip")):
        response = await web.get(url, headers={"Accept-Encoding": accepted}, auto_decompress=False)
        await response.read()
        assert response.headers["Content-Encoding"] == encoding
        assert response.headers["Vary"] == "Accept-Encoding"
    plain = await web.get(url, headers={"Accept-Encoding": "identity"})
    assert "Content-Encoding" not in plain.headers
    assert await plain.read() == (root / main).read_bytes()


async def test_nothing_outside_the_build_and_no_old_version(web: TestClient) -> None:
    home = f"/next/v/{next_game.VERSION}/"
    for path in (
        f"{home}assets/..%2F..%2Fnext_game.py",
        f"{home}assets/missing.js",
        "/next/v/000000000000/index.html",
    ):
        response = await web.get(path)
        assert response.status == 404, path
        assert response.headers["Cache-Control"] != "public, max-age=31536000, immutable"


async def test_a_page_of_an_earlier_deploy_gets_the_files_the_new_build_still_has(
    web: TestClient,
) -> None:
    """A page opened before a deploy loads its scenes later from its own (old) version."""
    root = next_game.NEXT / "assets"
    name = next(p for p in root.glob("*.js")).name
    old = "/next/v/000000000000/assets/"
    response = await web.get(old + name, allow_redirects=False)
    await response.read()
    assert response.status == 302
    assert response.headers["Location"] == f"/next/v/{next_game.VERSION}/assets/{name}"
    assert response.headers["Cache-Control"] == "no-store"
    for path in (old + "missing.js", old + "..%2F..%2Fnext_game.py"):
        response = await web.get(path, allow_redirects=False)
        await response.read()
        assert response.status == 404, path
        assert response.headers["Cache-Control"] == "no-store"


def test_the_committed_build_is_the_bots_one() -> None:
    """`npm run build:bot`: no demo in it (neither the demo world nor the editor's demo module),
    and none of the tool pages (lab, fx)."""
    files = {p.relative_to(next_game.NEXT).as_posix() for p in next_game.NEXT.rglob("*")}
    assert "index.html" in files
    assert not any(name.endswith((".html",)) and name != "index.html" for name in files)
    assert not [name for name in files if name.startswith("assets/demo-")]
    scripts = "".join(
        p.read_text(encoding="utf-8") for p in (next_game.NEXT / "assets").glob("*.js")
    )
    assert "demoCall" not in scripts
