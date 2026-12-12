"""The Mini App's files: the sites mounted on the server and the headers every answer carries."""

from pathlib import Path

from aiohttp import web

from shop_bot.webapp.sites import Site, file_response

__all__ = ["LEGACY", "add_headers", "default_sites", "file_response", "mount"]

# Not public: the owner's editor (served to admins by owner_js.py) and the fake server of the local
# preview (`?mock=1` from a plain static server), whose default settings must not ship.
PRIVATE = (
    "js/editor.js",
    "js/sheet.js",
    "js/scenarios.js",
    "js/samples-edit.js",
    "js/mock.js",
)
# The first Mini App: served at `/` as it always was, and at `/legacy/`.
LEGACY = Site(Path(__file__).parent / "legacy", "", PRIVATE)
NEW_ROOT = Path(__file__).parent / "miniapp"
NO_STORE = ("/api/", "/owner/", "/auth/", "/w/api/")
LONG_CACHE = ("/vendor/", "/fonts/", "/v/", "/w/v/")
# An emoji's picture (custom or animated) never changes and is the same for everyone.
LASTING = "/w/emoji/"
# Which emoji are animated changes once a day at most: a reload draws them without asking.
KEYS = "/w/api/anim"
MEDIA = ("/media/", "/w/file/")  # signed addresses that expire: a sample, a web chat picture
CACHED = web.AppKey("cached_prefixes", tuple)


def default_sites() -> tuple[Site, ...]:
    """The legacy site at `/` and `/legacy/`; once the new multipage tree (`miniapp/`) is in the
    repository it takes `/` and the legacy site stays at `/legacy/` only."""
    if NEW_ROOT.is_dir():
        return (Site(NEW_ROOT, "", multipage=True), LEGACY.at("legacy/"))
    return (LEGACY, LEGACY.at("legacy/"))


def mount(app: web.Application, *sites: Site) -> None:
    """The sites' routes, the longest prefix first: the site at `/` takes every address the
    others do not."""
    ordered = sorted(sites or default_sites(), key=lambda site: -len(site.prefix))
    for site in ordered:
        site.add_routes(app)
    app[CACHED] = tuple(site.cached for site in ordered)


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
    elif request.path.startswith((*LONG_CACHE, *request.app.get(CACHED, ()))):
        # Only a file kept for a year: a 404 so marked would stay in Cloudflare after a deploy.
        found = response.status in (200, 304)
        cache = "public, max-age=31536000, immutable" if found else "no-store"
    else:
        cache = "no-cache"
    response.headers["Cache-Control"] = cache
