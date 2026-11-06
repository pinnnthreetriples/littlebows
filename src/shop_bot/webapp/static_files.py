"""The Mini App's own files: index.html with its CSP, and the headers every answer carries."""

import base64
import hashlib
import re
from pathlib import Path

from aiohttp import web

STATIC = Path(__file__).parent / "static"
LONG_CACHE = ("/vendor/", "/fonts/")
INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.DOTALL)
TELEGRAM_FRAMES = "https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"


def _csp(html: str) -> str:
    """Inline scripts (the import map) are allowed by their hash, so any edit of them is followed."""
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
            "connect-src 'self'",
            "worker-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'none'",
            f"frame-ancestors 'self' {TELEGRAM_FRAMES}",
        ]
    )


async def index(_request: web.Request) -> web.Response:
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    return web.Response(
        text=html, content_type="text/html", headers={"Content-Security-Policy": _csp(html)}
    )


async def add_headers(request: web.Request, response: web.StreamResponse) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.path.startswith("/api/"):
        cache = "no-store"
    elif request.path.startswith(LONG_CACHE):
        cache = "public, max-age=31536000, immutable"
    else:
        cache = "no-cache"
    response.headers["Cache-Control"] = cache


def add_routes(app: web.Application) -> None:
    app.router.add_get("/", index)
    app.router.add_get("/index.html", index)
    app.router.add_static("/", STATIC, follow_symlinks=False)
