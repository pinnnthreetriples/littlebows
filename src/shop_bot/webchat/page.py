"""The web chat's page (/w/) and its files (/w/v/<version>/...), with a strict CSP: no inline
script, nothing from other sites. The version is a hash of the files, so a deploy is never
hidden behind a cached copy."""

import hashlib
from pathlib import Path

from aiohttp import web

from shop_bot.webapp.static_files import file_response

STATIC = Path(__file__).parent / "static"
CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' https://challenges.cloudflare.com",  # the sign-in's «я не робот»
        "frame-src https://challenges.cloudflare.com",
        "style-src 'self'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "connect-src 'self'",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ]
)


def _version() -> str:
    digest = hashlib.sha256()
    for path in sorted(STATIC.rglob("*")):
        if path.is_file() and path.name != "index.html":
            digest.update(path.name.encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


VERSION = _version()
PREFIX = f"/w/v/{VERSION}/"


async def index(_request: web.Request) -> web.Response:
    html = (STATIC / "index.html").read_text(encoding="utf-8").replace("{{v}}", PREFIX)
    headers = {"Content-Security-Policy": CSP, "X-Frame-Options": "DENY"}
    return web.Response(text=html, content_type="text/html", headers=headers)


async def asset(request: web.Request) -> web.FileResponse:
    root = STATIC.resolve()
    path = (root / request.match_info["name"]).resolve()
    # Only this version's: after a rollback an older page's address must not keep newer files.
    if request.match_info["version"] != VERSION:
        raise web.HTTPNotFound
    if not path.is_relative_to(root) or path.name == "index.html" or not path.is_file():
        raise web.HTTPNotFound
    return file_response(path)


async def to_page(_request: web.Request) -> web.Response:
    raise web.HTTPFound("/w/")


def add_routes(app: web.Application) -> None:
    app.router.add_get("/w", to_page)
    app.router.add_get("/w/", index)
    app.router.add_get("/w/v/{version}/{name:.+}", asset)
