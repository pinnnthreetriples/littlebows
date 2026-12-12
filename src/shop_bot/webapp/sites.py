"""A site the web server carries: a directory of files with its own version, address prefix and
list of private files, so the same serving rules mount more than once."""

import base64
import hashlib
import re
from pathlib import Path

from aiohttp import web

# The page's own files (css/, js/, vendor/, fonts/) as index.html links them.
ASSET = re.compile(r'((?:src|href)=")(?=(?:css|js|vendor|fonts)/)')
INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.DOTALL)
TELEGRAM_FRAMES = "https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"
# aiohttp types a file by Python's own table, which has no fonts: they went as octet-stream.
FONTS = {".woff2": "font/woff2", ".woff": "font/woff"}


def csp(html: str) -> str:
    """Inline scripts (the import map, Telegram's loader) are allowed by their hash: any edit of
    them is followed."""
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


def file_response(path: Path) -> web.FileResponse:
    """A static file of any page (the games, the web chat), a font with its own type."""
    font = FONTS.get(path.suffix)
    return web.FileResponse(path, headers={"Content-Type": font} if font else None)


def _version(root: Path) -> str:
    """A hash of every file the page loads: it changes exactly when a deploy changes one."""
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*")):
        if path.is_file() and path.name != "index.html":
            digest.update(path.relative_to(root).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


class Site:
    """`root` is served under the URL `/<prefix>` ("" or "legacy/"). index.html is never cached
    and names the files under `v/<version>/`: after a deploy no browser or Cloudflare cache can
    hand out the old scripts. Their relative imports and url()s stay under the same prefix.
    `private` files (relative to root) are not public."""

    def __init__(self, root: Path, prefix: str = "", private: tuple[str, ...] = ()) -> None:
        self.root, self.prefix, self.private = root, prefix, private
        self.version = _version(root)

    def at(self, prefix: str) -> "Site":
        """The same files at another address; the version is not hashed again."""
        other = Site.__new__(Site)
        other.root, other.prefix, other.private = self.root, prefix, self.private
        other.version = self.version
        return other

    @property
    def versioned(self) -> str:
        """The prefix of the files, relative to the root of the site: `v/<version>/`."""
        return f"v/{self.version}/"

    @property
    def cached(self) -> str:
        """The URL prefix whose answers are kept for a year."""
        return f"/{self.prefix}v/"

    def page(self) -> str:
        html = (self.root / "index.html").read_text(encoding="utf-8")
        html = ASSET.sub(rf"\g<1>{self.versioned}", html)
        return html.replace('"./vendor/', f'"./{self.versioned}vendor/')  # the import map

    async def index(self, _request: web.Request) -> web.Response:
        html = self.page()
        return web.Response(
            text=html, content_type="text/html", headers={"Content-Security-Policy": csp(html)}
        )

    async def asset(self, request: web.Request) -> web.FileResponse:
        """A public file: anything in the root but index.html (index) and `private`."""
        root = self.root.resolve()
        try:
            path = (root / request.match_info["name"]).resolve()
        except (ValueError, OSError):  # a NUL byte, a name the system refuses
            raise web.HTTPNotFound from None
        hidden = {(root / name).resolve() for name in (*self.private, "index.html")}
        if not path.is_relative_to(root) or path in hidden or not path.is_file():
            raise web.HTTPNotFound
        return file_response(path)

    async def to_root(self, _request: web.Request) -> web.Response:
        raise web.HTTPFound(f"/{self.prefix}")

    def add_routes(self, app: web.Application) -> None:
        base = f"/{self.prefix}"
        if self.prefix:
            app.router.add_get(base.rstrip("/"), self.to_root)
        app.router.add_get(base, self.index)
        app.router.add_get(f"{base}index.html", self.index)
        app.router.add_get(f"{base}{self.versioned}{{name:.+}}", self.asset)
        app.router.add_get(f"{base}{{name:.+}}", self.asset)
