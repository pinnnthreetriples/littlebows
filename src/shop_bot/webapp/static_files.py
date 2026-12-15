"""The Mini App's own files: index.html with its CSP, and the headers every answer carries."""

import base64
import hashlib
import re
from pathlib import Path

from aiohttp import web

STATIC = Path(__file__).parent / "static"
# Not public: the owner's editor (served to admins by owner_js.py) and the fake server of the local
# preview (`?mock=1` from a plain static server), whose default settings must not ship.
PRIVATE = (
    "js/editor.js",
    "js/sheet.js",
    "js/scenarios.js",
    "js/samples-edit.js",
    "js/room-editor.js",
    "js/mock.js",
)
NO_STORE = ("/api/", "/owner/", "/auth/", "/w/api/")
# "/proto/" is the test stand's new Mini App: every deploy puts it into a folder named by its commit.
# "/next/v/<version>/" is the new games Mini App (next_game.py), named by its files.
LONG_CACHE = ("/vendor/", "/fonts/", "/v/", "/w/v/", "/proto/", "/next/v/")
# Files with .br/.gz copies beside them (prototypes/minigames-next/tools/compress.mjs).
PACKED = "/next/v/"
# An emoji's picture (custom or animated) never changes and is the same for everyone.
LASTING = "/w/emoji/"
# Which emoji are animated changes once a day at most: a reload draws them without asking.
KEYS = "/w/api/anim"
MEDIA = ("/media/", "/w/file/")  # signed addresses that expire: a sample, a web chat picture
# The page's own files (css/, js/, vendor/, fonts/) as index.html links them.
ASSET = re.compile(r'((?:src|href)=")(?=(?:css|js|vendor|fonts)/)')
INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.DOTALL)
TELEGRAM_FRAMES = "https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"
# aiohttp types a file by Python's own table, which has no fonts and, on the server, no WebP:
# they went as octet-stream.
FONTS = {".woff2": "font/woff2", ".woff": "font/woff", ".webp": "image/webp"}


def csp(html: str, connect: str = "'self'") -> str:
    """Inline scripts (the import map, Telegram's loader) are allowed by their hash: any edit of
    them is followed. `connect`: where the page may fetch from."""
    hashes = " ".join(
        "'sha256-" + base64.b64encode(hashlib.sha256(body.encode()).digest()).decode() + "'"
        for body in INLINE_SCRIPT.findall(html)
    )
    return "; ".join(
        [
            "default-src 'self'",
            f"script-src 'self' https://telegram.org {hashes}".strip(),
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            "media-src 'self' data: blob:",
            f"connect-src {connect}",
            "worker-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'none'",
            f"frame-ancestors 'self' {TELEGRAM_FRAMES}",
        ]
    )


def _version() -> str:
    """A hash of every file the page loads: it changes exactly when a deploy changes one."""
    digest = hashlib.sha256()
    for path in sorted(STATIC.rglob("*")):
        if path.is_file() and path.name != "index.html":
            digest.update(path.relative_to(STATIC).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


# The files are served under /v/<version>/ as well: index.html is never cached, so after a deploy
# it names new addresses and no browser or Cloudflare cache can hand out the old scripts. Their
# relative imports and url()s stay under the same prefix.
VERSION = _version()
PREFIX = f"v/{VERSION}/"


def page() -> str:
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    html = ASSET.sub(rf"\g<1>{PREFIX}", html)
    return html.replace('"./vendor/', f'"./{PREFIX}vendor/')  # the import map


async def index(_request: web.Request) -> web.Response:
    html = page()
    return web.Response(
        text=html, content_type="text/html", headers={"Content-Security-Policy": csp(html)}
    )


async def add_headers(request: web.Request, response: web.StreamResponse) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.path.startswith(LASTING):
        lasting = response.status == 200
        cache = "public, max-age=31536000, immutable" if lasting else "no-store"
    elif request.path == KEYS and response.status == 200:
        cache = "private, max-age=3600"
    elif request.path.startswith(NO_STORE):
        cache = "no-store"
    elif request.path.startswith(MEDIA):
        cache = "private, max-age=3600"
    elif request.path.startswith(LONG_CACHE) and not request.path.endswith("/index.html"):
        # A page is asked every time: its CSP may change while its files stay the same.
        # Only a file kept for a year: a 404 so marked would stay in Cloudflare after a deploy.
        found = response.status in (200, 304)
        cache = "public, max-age=31536000, immutable" if found else "no-store"
        if request.path.startswith(PACKED):
            # the games' files go out packed when the phone accepts it (their .br/.gz copies)
            response.headers["Vary"] = "Accept-Encoding"
    else:
        cache = "no-cache"
    response.headers["Cache-Control"] = cache


async def asset(request: web.Request) -> web.FileResponse:
    """A public file of the page: anything in static/ but index.html (index) and PRIVATE."""
    root = STATIC.resolve()
    path = (root / request.match_info["name"]).resolve()
    hidden = {(root / name).resolve() for name in (*PRIVATE, "index.html")}
    if not path.is_relative_to(root) or path in hidden or not path.is_file():
        raise web.HTTPNotFound
    return file_response(path)


def file_response(path: Path) -> web.FileResponse:
    """A static file of either page (the games, the web chat), a font with its own type."""
    font = FONTS.get(path.suffix)
    return web.FileResponse(path, headers={"Content-Type": font} if font else None)


def add_routes(app: web.Application) -> None:
    app.router.add_get("/", index)
    app.router.add_get("/index.html", index)
    app.router.add_get(f"/{PREFIX}{{name:.+}}", asset)
    app.router.add_get("/{name:.+}", asset)
