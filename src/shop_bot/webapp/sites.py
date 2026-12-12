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
HEAD = re.compile(r"<head\b[^>]*>", re.IGNORECASE)
TELEGRAM_FRAMES = "https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"
# aiohttp types a file by Python's own table, which has no fonts: they went as octet-stream.
FONTS = {".woff2": "font/woff2", ".woff": "font/woff"}
# What a multipage site serves, and nothing else (a .py, .md or dotfile left in the tree is a 404).
# .json is in: the art and sound packs of such a site may carry descriptors read with fetch(), and
# the whole tree is public anyway. Python's table lacks some of these types and nosniff needs the
# right ones.
TYPES = {
    **FONTS,
    ".mjs": "text/javascript",
    ".webp": "image/webp",
    ".webm": "video/webm",
    ".m4a": "audio/mp4",
    ".json": "application/json",
}
EXTENSIONS = frozenset(
    {".html", ".css", ".js", ".mjs", ".json", ".png", ".jpg", ".jpeg", ".webp", ".svg"}
    | {".woff2", ".woff", ".webm", ".m4a", ".mp3", ".wav", ".ico"}
)


def csp(html: str, base: str = "none") -> str:
    """Inline scripts (the import map, Telegram's loader) are allowed by their hash: any edit of
    them is followed. A site that uses `<base>` needs `base-uri 'self'`: the only loosening."""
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
            f"base-uri '{base}'",
            f"frame-ancestors 'self' {TELEGRAM_FRAMES}",
        ]
    )


def file_response(path: Path, types: dict[str, str] = FONTS) -> web.FileResponse:
    """A static file of any page (the games, the web chat), a font with its own type."""
    kind = types.get(path.suffix)
    return web.FileResponse(path, headers={"Content-Type": kind} if kind else None)


def _version(root: Path, pages: bool) -> str:
    """A hash of every file the page loads: it changes exactly when a deploy changes one. A
    multipage site hashes its pages too: they are served under the versioned address as well."""
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*")):
        if path.is_file() and (pages or path.name != "index.html"):
            digest.update(path.relative_to(root).as_posix().encode())
            digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


class Site:
    """`root` is served under the URL `/<prefix>` ("" or "legacy/"). index.html is never cached
    and names the files under `v/<version>/`: after a deploy no browser or Cloudflare cache can
    hand out the old scripts. Their relative imports and url()s stay under the same prefix.
    `private` files (relative to root) are not public.

    `multipage`: every .html page of the tree is a page, not only index.html. Each gets
    `<base href="/<prefix>v/<version>/">` as the first tag of its head, so every relative address
    in it resolves under the versioned, long-cached prefix while the page's own address stays
    stable. Each page carries its CSP, and only files of the allowed extensions are served."""

    def __init__(
        self,
        root: Path,
        prefix: str = "",
        private: tuple[str, ...] = (),
        multipage: bool = False,
    ) -> None:
        self.root, self.prefix, self.private, self.multipage = root, prefix, private, multipage
        self.version = _version(root, multipage)

    def at(self, prefix: str) -> "Site":
        """The same files at another address; the version is not hashed again."""
        other = Site.__new__(Site)
        other.root, other.prefix, other.private = self.root, prefix, self.private
        other.multipage, other.version = self.multipage, self.version
        return other

    @property
    def versioned(self) -> str:
        """The prefix of the files, relative to the root of the site: `v/<version>/`."""
        return f"v/{self.version}/"

    @property
    def cached(self) -> str:
        """The URL prefix whose answers are kept for a year."""
        return f"/{self.prefix}v/"

    def page(self, name: str = "index.html") -> str:
        html = (self.root / name).read_text(encoding="utf-8")
        if self.multipage:
            return self._with_base(html)
        html = ASSET.sub(rf"\g<1>{self.versioned}", html)
        return html.replace('"./vendor/', f'"./{self.versioned}vendor/')  # the import map

    def _with_base(self, html: str) -> str:
        base = f'<base href="/{self.prefix}{self.versioned}">'
        head = HEAD.search(html)
        if head is None:  # no head: the browser makes one, the base is still the first tag
            return base + html
        return html[: head.end()] + base + html[head.end() :]

    def _answer(self, name: str = "index.html") -> web.Response:
        html = self.page(name)
        policy = csp(html, "self" if self.multipage else "none")
        return web.Response(
            text=html, content_type="text/html", headers={"Content-Security-Policy": policy}
        )

    async def index(self, _request: web.Request) -> web.Response:
        return self._answer()

    async def asset(self, request: web.Request) -> web.StreamResponse:
        """A public file: anything in the root but index.html (index) and `private`. A multipage
        site also answers its pages and refuses extensions that are not on its list."""
        root = self.root.resolve()
        try:
            path = (root / request.match_info["name"]).resolve()
        except (ValueError, OSError):  # a NUL byte, a name the system refuses
            raise web.HTTPNotFound from None
        hidden = {(root / name).resolve() for name in self.private}
        if not self.multipage:
            hidden.add((root / "index.html").resolve())
        if not path.is_relative_to(root) or path in hidden or not path.is_file():
            raise web.HTTPNotFound
        if not self.multipage:
            return file_response(path)
        relative, suffix = path.relative_to(root), path.suffix.lower()
        if suffix not in EXTENSIONS or any(part.startswith(".") for part in relative.parts):
            raise web.HTTPNotFound
        if suffix == ".html":
            return self._answer(relative.as_posix())
        return file_response(path, TYPES)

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
