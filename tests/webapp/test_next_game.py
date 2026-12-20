"""The games Mini App at /next/: the page itself, its files, the caching, and that the committed
build is the bot's one (no demo)."""

import re

from aiohttp.test_utils import TestClient

from shop_bot.webapp import next_game

PAGE = next_game.PAGE
LINKED = re.compile(r'(?:src|href)="\./(assets/[^"]+)"')


async def test_the_old_addresses_move_to_the_page_keeping_the_query(web: TestClient) -> None:
    """Old buttons, bookmarks and links (the Mini App before this one, a build's page before
    /next/ was the page); the browser keeps the #… across the move."""
    for path, query in (
        ("/", ""),
        ("/index.html", ""),
        ("/next", ""),
        ("/?p=samples&edit=3", "?p=samples&edit=3"),
        ("/next/v/0123456789ab/index.html?start=1", "?start=1"),
    ):
        response = await web.get(path, allow_redirects=False)
        await response.read()
        assert response.status == 302, path
        assert response.headers["Location"] == PAGE + query, path
        assert "immutable" not in response.headers["Cache-Control"], path


async def test_the_files_of_the_mini_app_before_are_gone(web: TestClient) -> None:
    for path in ("/js/app.js", "/v/000000000000/js/app.js", "/owner/x/editor.js", "/nope.txt"):
        assert (await web.get(path)).status == 404, path


def test_a_buttons_address_for_the_site_is_the_games_one() -> None:
    base = "https://games.test"
    for url, page in (
        (base, "/next/"),
        (f"{base}/", "/next/"),
        (f"{base}/index.html#x=1", "/next/"),
        (f"{base}?p=samples&edit=2", "/next/?p=samples&edit=2"),
        (f"{base}/next/?p=samples#old", "/next/?p=samples"),
    ):
        assert next_game.page_url(base, url) == base + page


async def test_the_page_and_every_file_it_links_are_served_and_kept(web: TestClient) -> None:
    response = await web.get(PAGE)
    html = await response.text()
    assert response.status == 200
    assert response.headers["Cache-Control"] == "no-cache"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    policy = response.headers["Content-Security-Policy"]
    assert "connect-src 'self' data: blob:" in policy and "sha256-" in policy
    assert "frame-ancestors 'self' https://web.telegram.org" in policy
    linked = LINKED.findall(html)
    assert any(name.startswith("assets/main-") for name in linked)
    for name in linked:
        asset = await web.get(f"/next/{name}")
        assert asset.status == 200, name
        assert asset.headers["Cache-Control"] == "public, max-age=31536000, immutable"


async def test_the_page_is_packed_revalidated_and_names_its_script_first(web: TestClient) -> None:
    plain = await web.get(PAGE, headers={"Accept-Encoding": "identity"})
    body = await plain.read()
    assert body == (next_game.NEXT / "index.html").read_bytes()
    etag = plain.headers["ETag"]
    for accepted, encoding in (("br, gzip", "br"), ("gzip, br;q=0", "gzip")):
        packed = await web.get(PAGE, headers={"Accept-Encoding": accepted}, auto_decompress=False)
        await packed.read()
        assert packed.headers["Content-Encoding"] == encoding
        assert packed.headers["Vary"] == "Accept-Encoding"
        assert packed.headers["ETag"] == etag
    same = await web.get(PAGE, headers={"If-None-Match": etag})
    assert same.status == 304 and not await same.read()
    other = await web.get(PAGE, headers={"If-None-Match": '"old"'})
    assert other.status == 200
    link = plain.headers["Link"]
    assert link.startswith("<https://telegram.org>; rel=preconnect, </next/assets/main-")
    for part in link.split(", ")[1:]:
        name = part.split(">", 1)[0].removeprefix("</next/")
        assert part.endswith("rel=preload; as=script; crossorigin"), part
        assert f'"./{name}"' in body.decode(), name


async def test_the_pictures_and_fonts_have_their_types(web: TestClient) -> None:
    root = next_game.NEXT / "assets"
    for suffix, kind in ((".webp", "image/webp"), (".woff2", "font/woff2")):
        found = next(p for p in root.rglob(f"*{suffix}"))
        name = found.relative_to(root).as_posix()
        response = await web.get(f"{next_game.ASSETS}{name}")
        assert response.headers["Content-Type"] == kind


async def test_the_scripts_go_out_packed_when_the_phone_accepts_it(web: TestClient) -> None:
    root = next_game.NEXT / "assets"
    main = next(root.glob("main-*.js")).name
    url = f"{next_game.ASSETS}{main}"
    for accepted, encoding in (("br, gzip", "br"), ("gzip", "gzip")):
        response = await web.get(url, headers={"Accept-Encoding": accepted}, auto_decompress=False)
        await response.read()
        assert response.headers["Content-Encoding"] == encoding
        assert response.headers["Vary"] == "Accept-Encoding"
    plain = await web.get(url, headers={"Accept-Encoding": "identity"})
    assert "Content-Encoding" not in plain.headers
    assert await plain.read() == (root / main).read_bytes()


async def test_nothing_outside_the_build(web: TestClient) -> None:
    for path in (
        f"{next_game.ASSETS}..%2F..%2Fnext_game.py",
        f"{next_game.ASSETS}missing.js",
        f"{next_game.ASSETS}manifest.json",
    ):
        response = await web.get(path)
        assert response.status == 404, path
        assert response.headers["Cache-Control"] != "public, max-age=31536000, immutable"


async def test_a_page_of_an_earlier_build_gets_the_files_the_new_build_still_has(
    web: TestClient,
) -> None:
    """A page opened before a deploy loads its scenes later from its own (old) address."""
    root = next_game.NEXT / "assets"
    name = next(p for p in root.glob("*.js")).name
    old = "/next/v/000000000000/assets/"
    response = await web.get(old + name, allow_redirects=False)
    await response.read()
    assert response.status == 302
    assert response.headers["Location"] == f"{next_game.ASSETS}{name}"
    assert response.headers["Cache-Control"] == "no-store"
    for path in (old + "missing.js", old + "..%2F..%2Fnext_game.py"):
        response = await web.get(path, allow_redirects=False)
        await response.read()
        assert response.status == 404, path
        assert response.headers["Cache-Control"] == "no-store"


def test_the_committed_build_is_the_bots_one() -> None:
    """`npm run build:bot`: no demo in it (neither the demo world nor the editor's demo module),
    none of the tool pages (lab, fx), and no list of pictures to fetch (it is in the script)."""
    files = {p.relative_to(next_game.NEXT).as_posix() for p in next_game.NEXT.rglob("*")}
    assert "index.html" in files
    assert "assets/manifest.json" not in files
    assert not any(name.endswith((".html",)) and name != "index.html" for name in files)
    assert not [name for name in files if name.startswith("assets/demo-")]
    scripts = "".join(
        p.read_text(encoding="utf-8") for p in (next_game.NEXT / "assets").glob("*.js")
    )
    assert "demoCall" not in scripts
