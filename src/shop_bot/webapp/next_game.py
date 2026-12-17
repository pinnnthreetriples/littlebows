"""The games Mini App (PixiJS) at /next/: the build of prototypes/minigames-next.

The server has no Node, so the build is committed in webapp/next/ (`npm run build:bot` there,
then copy dist-bot/; CI checks the copy is the build of the source). That build has no demo: it
always talks to /api/ with Telegram's initData or the session of a login link.

/next/ is a small page that moves to /next/v/<version>/index.html, keeping the query and the #…
(Telegram's data, a login link's session). So do / and /index.html, where the Mini App before this one
lived: old buttons, bookmarks and links lead here. Every file under /next/v/<version>/ is kept for a year: a deploy that changes any of
them changes the version, so no browser or Cloudflare cache hands out an old one.

A page opened before a deploy still loads its scenes' files later from its own version: such a file
that the new build has too (Vite names files by their content) is sent on to the current version
(a 302, never cached); one the new build lacks is a 404, and the game then reloads through /next/."""

import hashlib
import json
from pathlib import Path

from aiohttp import web

from shop_bot.webapp.static_files import csp, file_response

NEXT = Path(__file__).parent / "next"


def _version() -> str:
    digest = hashlib.sha256()
    for path in sorted(NEXT.rglob("*")):
        if path.is_file():
            digest.update(path.relative_to(NEXT).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


VERSION = _version()
HOME = f"/next/v/{VERSION}/"


# Pixi fetches its own pictures from data: and blob: addresses (no other site).
CONNECT = "'self' data: blob:"


def _html(html: str) -> web.Response:
    headers = {"Content-Security-Policy": csp(html, CONNECT)}
    return web.Response(text=html, content_type="text/html", headers=headers)


async def entry(_request: web.Request) -> web.Response:
    target = json.dumps(f"{HOME}index.html")
    return _html(
        '<!doctype html><meta charset="utf-8"><title>Игры</title>'
        f"<script>location.replace({target} + location.search + location.hash)</script>"
    )


async def page(_request: web.Request) -> web.Response:
    return _html((NEXT / "index.html").read_text(encoding="utf-8"))


def _file(name: str) -> Path:
    root = (NEXT / "assets").resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise web.HTTPNotFound
    return path


async def asset(request: web.Request) -> web.FileResponse:
    return file_response(_file(request.match_info["name"]))


async def old_asset(request: web.Request) -> web.Response:
    """A file asked by a page of an earlier deploy (see the module's doc)."""
    name = request.match_info["name"]
    _file(name)
    raise web.HTTPFound(f"{HOME}assets/{name}")


def add_routes(app: web.Application) -> None:
    for path in ("/", "/index.html", "/next", "/next/"):
        app.router.add_get(path, entry)
    app.router.add_get(f"{HOME}index.html", page)
    app.router.add_get(f"{HOME}assets/{{name:.+}}", asset)
    app.router.add_get("/next/v/{version}/assets/{name:.+}", old_asset)


def page_url(base: str, url: str) -> str:
    """The game's address for a Mini App button's `url` on our site `base`: an old button's root
    address becomes /next/, the query is kept and the #… is dropped."""
    path, mark, query = url.split("#", 1)[0][len(base) :].partition("?")
    if path in ("", "/", "/index.html"):
        path = "/next/"
    return f"{base}{path}{mark}{query}"
