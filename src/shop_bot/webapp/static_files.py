"""What the pages of the server share (the game: next_game.py, the web chat): the CSP, the headers
every answer carries and the type of a file."""

import base64
import hashlib
import re
from pathlib import Path

from aiohttp import web

NO_STORE = ("/api/", "/auth/", "/w/api/", "/healthz", "/report", "/media/peek-src/")
# The owner's editor of the game (owner_js.py): signed for one admin, kept by nobody.
OWNER = re.compile(r"/next/(v/[^/]+/)?owner/")
# The web chat's files under its version; the games Mini App's (next_game.py), each named by its
# content; an old build's addresses of them (only redirects and 404s now, so never kept).
LONG_CACHE = ("/w/v/", "/next/assets/", "/next/v/")
# Files with .br/.gz copies beside them (prototypes/minigames-next/tools/compress.mjs).
PACKED = "/next/assets/"
# An emoji's picture (custom or animated) never changes and is the same for everyone.
LASTING = "/w/emoji/"
# Which emoji are animated changes once a day at most: a reload draws them without asking.
KEYS = "/w/api/anim"
PHOTO = "/api/photo"
MEDIA = ("/media/", "/w/file/")  # signed addresses that expire: a sample, a web chat picture
# A video's blurred piece (peek_files.py): may be taken away by the owner, so kept a day at most.
PIECES = "/next/peek/"
INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.DOTALL)
TELEGRAM_FRAMES = "https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"
# aiohttp types a file by Python's own table, which has no fonts and, on the server, no WebP:
# they went as octet-stream.
FONTS = {".woff2": "font/woff2", ".woff": "font/woff", ".webp": "image/webp"}


def csp(html: str, connect: str = "'self'") -> str:
    """Inline scripts (the loading screen, Telegram's loader) are allowed by their hash: any edit of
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


async def add_headers(request: web.Request, response: web.StreamResponse) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.path.startswith(LASTING):
        lasting = response.status == 200
        cache = "public, max-age=31536000, immutable" if lasting else "no-store"
    elif request.path in (KEYS, PHOTO) and response.status == 200:
        cache = "private, max-age=3600"
    elif request.path.startswith(NO_STORE) or OWNER.match(request.path):
        cache = "no-store"
    elif request.path.startswith(MEDIA):
        cache = "private, max-age=3600"
    elif request.path.startswith(PIECES):
        cache = "private, max-age=86400" if response.status == 200 else "no-store"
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


def file_response(path: Path) -> web.FileResponse:
    """A static file of either page (the games, the web chat), a font with its own type."""
    font = FONTS.get(path.suffix)
    return web.FileResponse(path, headers={"Content-Type": font} if font else None)
