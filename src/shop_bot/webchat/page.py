"""The web chat's page (/w/) and its files (/w/v/<version>/...), with a strict CSP: no inline
script, nothing from other sites. The version is a hash of the files, so a deploy is never
hidden behind a cached copy."""

import hashlib
import json
import logging
import re
from html import escape
from pathlib import Path

from aiogram.exceptions import TelegramAPIError
from aiohttp import web

from shop_bot.webapp.keys import BOT, CONFIG
from shop_bot.webapp.static_files import file_response
from shop_bot.webchat import human

logger = logging.getLogger(__name__)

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


HEADERS = {"Content-Security-Policy": CSP, "X-Frame-Options": "DENY"}
# Addresses that answer machines (the API, files): their 404 stays plain, not a page.
NOT_PAGES = ("/api/", "/w/api/", "/w/v/", "/w/emoji/", "/w/file/", "/w/ws")


# The script of «я не робот» (check.js), started with the page's own files.
CHECK_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
CHECK_PRELOAD = f'<link rel="preload" href="{CHECK_SCRIPT}" as="script">'


def _links() -> str:
    """The page's files as a Link header: with Cloudflare's Early Hints on, the browser starts on
    them while this server still answers. Cloudflare passes on only preload and preconnect, so the
    scripts go as `preload` here (index.html has them as modulepreload)."""
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(r'<link rel="modulepreload" href="\{\{v\}\}([^"]+)"', html)
    return ", ".join(
        [
            f"<{PREFIX}chat.css>; rel=preload; as=style",
            *(
                f"<{PREFIX}{name}>; rel=preload; as=script; crossorigin"
                for name in ("chat.js", *scripts)
            ),
        ]
    )


LINKS = _links()


async def greeting(app: web.Application) -> dict[str, str]:
    """What the sign-in shows and needs: the bot's name, where to get a code, the key of «я не
    робот». Telegram out of reach leaves the name out: the page opens all the same."""
    check = human.site_key(app[CONFIG])
    try:
        bot = await app[BOT].me()  # asked of Telegram once, then remembered
    except (TelegramAPIError, OSError) as error:
        logger.warning("The site opens without the bot's name: %s", type(error).__name__)
        return {"bot": "", "title": "", "check": check}
    return {"bot": bot.username or "", "title": bot.first_name, "check": check}


def _origin(request: web.Request) -> str:
    """https://<host> behind Cloudflare (cloudflared speaks plain HTTP to the app)."""
    forwarded = request.headers.get("X-Forwarded-Proto")
    scheme = forwarded if forwarded in ("http", "https") else request.scheme  # goes into the HTML
    return f"{scheme}://{request.host}"


async def index(request: web.Request) -> web.Response:
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    html = html.replace("{{v}}", PREFIX).replace("{{origin}}", _origin(request))
    hello, links = await greeting(request.app), LINKS
    if hello["check"]:
        links += f", <{CHECK_SCRIPT}>; rel=preload; as=script"
    html = html.replace("{{check}}", CHECK_PRELOAD if hello["check"] else "")
    html = html.replace("{{hello}}", escape(json.dumps(hello, ensure_ascii=False)))
    return web.Response(text=html, content_type="text/html", headers={**HEADERS, "Link": links})


def not_found_page() -> web.Response:
    html = (STATIC / "404.html").read_text(encoding="utf-8").replace("{{v}}", PREFIX)
    return web.Response(status=404, text=html, content_type="text/html", headers=HEADERS)


@web.middleware
async def friendly_404(request: web.Request, handler) -> web.StreamResponse:
    """A person who opens a wrong address sees a page with a way back, not «404: Not Found»."""
    try:
        return await handler(request)
    except web.HTTPNotFound:
        wants_page = request.method in {"GET", "HEAD"} and "text/html" in request.headers.get(
            "Accept", ""
        )
        if not wants_page or request.path.startswith(NOT_PAGES):
            raise
        return not_found_page()


async def asset(request: web.Request) -> web.FileResponse:
    root = STATIC.resolve()
    path = (root / request.match_info["name"]).resolve()
    # Only this version's: after a rollback an older page's address must not keep newer files.
    if request.match_info["version"] != VERSION:
        raise web.HTTPNotFound
    if not path.is_relative_to(root) or path.suffix == ".html" or not path.is_file():
        raise web.HTTPNotFound
    return file_response(path)


async def to_page(request: web.Request) -> web.Response:
    query = f"?{request.query_string}" if request.query_string else ""
    raise web.HTTPFound(f"/w/{query}")


def add_routes(app: web.Application) -> None:
    app.router.add_get("/w", to_page)
    app.router.add_get("/w/", index)
    app.router.add_get("/w/v/{version}/{name:.+}", asset)
