"""The games Mini App (PixiJS) at /next/: the build of prototypes/minigames-next.

The server has no Node, so the build is committed in webapp/next/ (`npm run build:bot` there,
then copy dist-bot/; CI checks the copy is the build of the source). That build has no demo: it
always talks to /api/ with Telegram's initData or the session of a login link.

/next/ is the page itself: no step before it. / and /index.html, where the Mini App before this one
lived, and /next move to it (a 302 keeps the query, the browser keeps the #…: Telegram's data, a
login link's session). The page is asked every time but answers 304 while it is the same (its ETag),
packed when the phone accepts it, with a Link header naming its main script, so Cloudflare's Early
Hints start it before the page arrives.

Every file under /next/assets/ carries its content's hash in its name (Vite's scripts, the pictures
of tools/build-assets.mjs) and is kept for a year: a deploy changes the names of the files it
changes and no others, so a phone fetches only those.

Pages of the builds before this one asked /next/v/<version>/…: a file the current build still has is
sent on to /next/assets/ (a 302, never cached), one it lacks is a 404, and such a page then reloads
through /next/.

Every answer of /api/ names the build served (`X-Game-Build`: the page's main script, which every change of
the game renames), so an open page learns of a new one from what it asks anyway and starts over by itself
while its player does nothing (prototypes/minigames-next/src/scenes/homeUpdate.ts)."""

import hashlib
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from aiohttp import web

from shop_bot.webapp.static_files import csp, file_response

NEXT = Path(__file__).parent / "next"
PAGE = "/next/"
ASSETS = "/next/assets/"
TELEGRAM = "https://telegram.org"
BUILD = "X-Game-Build"

# Pixi fetches its own pictures from data: and blob: addresses (no other site).
CONNECT = "'self' data: blob:"
ENTRY = re.compile(r'<script type="module"[^>]*\bsrc="\./assets/([^"]+)"')
PRELOADS = re.compile(r'<link rel="modulepreload"[^>]*\bhref="\./assets/([^"]+)"')


@dataclass(frozen=True)
class Page:
    html: str
    packed: dict[str, bytes]  # "br"/"gzip" → the page so packed (tools/compress.mjs)
    etag: str
    headers: dict[str, str]
    build: str  # the main script's name ("": the page has none)


@cache
def page_files() -> Page:
    """The committed page, read once: it changes only with a deploy, which restarts the bot."""
    raw = (NEXT / "index.html").read_bytes()
    html = raw.decode("utf-8")
    packed = {
        coding: (NEXT / f"index.html{suffix}").read_bytes()
        for coding, suffix in (("br", ".br"), ("gzip", ".gz"))
        if (NEXT / f"index.html{suffix}").is_file()
    }
    main = ENTRY.findall(html)[:1]
    scripts = [*main, *PRELOADS.findall(html)]
    link = [f"<{TELEGRAM}>; rel=preconnect"] + [
        f"<{ASSETS}{name}>; rel=preload; as=script; crossorigin" for name in scripts
    ]
    headers = {"Content-Security-Policy": csp(html, CONNECT), "Link": ", ".join(link)}
    etag = f'"{hashlib.sha256(raw).hexdigest()[:20]}"'
    return Page(html, packed, etag, headers, "".join(main))


def _accepted(request: web.Request) -> set[str]:
    """The packings the phone takes (one turned off by q=0 is not)."""
    taken = set()
    for part in request.headers.get("Accept-Encoding", "").split(","):
        name, _, params = part.strip().partition(";")
        if params.replace(" ", "") not in ("q=0", "q=0.0", "q=0.00", "q=0.000"):
            taken.add(name.strip().lower())
    return taken


async def page(request: web.Request) -> web.Response:
    p = page_files()
    headers = {**p.headers, "ETag": p.etag, "Vary": "Accept-Encoding"}
    if p.etag in (t.strip() for t in request.headers.get("If-None-Match", "").split(",")):
        return web.Response(status=304, headers=headers)
    accepted = _accepted(request)
    for coding in ("br", "gzip"):
        if coding in accepted and coding in p.packed:
            headers["Content-Encoding"] = coding
            return web.Response(
                body=p.packed[coding], content_type="text/html", charset="utf-8", headers=headers
            )
    return web.Response(text=p.html, content_type="text/html", headers=headers)


async def name_build(request: web.Request, response: web.StreamResponse) -> None:
    if request.path.startswith("/api/") and (build := page_files().build):
        response.headers[BUILD] = build


async def to_page(request: web.Request) -> web.Response:
    """The addresses that lead to the page: the old Mini App's, /next without its slash and an
    old build's page."""
    query = request.query_string
    raise web.HTTPFound(PAGE + (f"?{query}" if query else ""))


def _file(name: str) -> Path:
    root = (NEXT / "assets").resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise web.HTTPNotFound
    return path


async def asset(request: web.Request) -> web.FileResponse:
    return file_response(_file(request.match_info["name"]))


async def old_asset(request: web.Request) -> web.Response:
    """A file asked by a page of an earlier build (see the module's doc)."""
    name = request.match_info["name"]
    _file(name)
    raise web.HTTPFound(f"{ASSETS}{name}")


def add_routes(app: web.Application) -> None:
    for path in ("/", "/index.html", "/next", "/next/v/{version}/index.html"):
        app.router.add_get(path, to_page)
    app.router.add_get(PAGE, page)
    app.router.add_get(ASSETS + "{name:.+}", asset)
    app.router.add_get("/next/v/{version}/assets/{name:.+}", old_asset)
    app.on_response_prepare.append(name_build)


def page_url(base: str, url: str) -> str:
    """The game's address for a Mini App button's `url` on our site `base`: an old button's root
    address becomes /next/, the query is kept and the #… is dropped."""
    path, mark, query = url.split("#", 1)[0][len(base) :].partition("?")
    if path in ("", "/", "/index.html"):
        path = "/next/"
    return f"{base}{path}{mark}{query}"
