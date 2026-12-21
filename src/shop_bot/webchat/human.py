"""«Я не робот» for the web chat's sign-in: Cloudflare Turnstile.

The page gets a token from the widget (static/check.js) and sends it with «Начать» or a code;
the server asks Cloudflare whether it is genuine. With no key in the settings the check is off."""

import logging

import aiohttp

from shop_bot.config import Settings

logger = logging.getLogger(__name__)
VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
SECONDS = 5
MAX_TOKEN = 2048  # Turnstile's limit for a token
MAX_WHY = 64


def site_key(config: Settings) -> str:
    """The widget's public key for the page; empty when the check is off."""
    return config.turnstile_site_key if config.turnstile_secret else ""


async def _ask(secret: str, token: str, address: str) -> dict:
    payload = {"secret": secret, "response": token, "remoteip": address}
    timeout = aiohttp.ClientTimeout(total=SECONDS)
    async with (
        aiohttp.ClientSession(timeout=timeout) as http,
        http.post(VERIFY, json=payload) as resp,
    ):
        found = await resp.json()
    return found if isinstance(found, dict) else {}


async def passed(config: Settings, token: str, address: str, host: str, why: str = "") -> bool:
    """Whether the visitor passed the check on this site: `host`, the address the page was opened
    at (the site answers on more than one: games.… and the shop's own domain). Cloudflare out of
    reach lets the visitor in, on purpose, with a warning in the log: the limits (auth.py) still
    hold, and the shop does not close with Cloudflare.
    `why`: what the page says went wrong when it has no token; a refusal is logged with it."""
    if not site_key(config) or config.turnstile_secret is None:
        return True
    if not token or len(token) > MAX_TOKEN:
        logger.warning("Turnstile: no token from the page (%r)", why[:MAX_WHY])
        return False
    try:
        found = await _ask(config.turnstile_secret.get_secret_value(), token, address)
    except (aiohttp.ClientError, TimeoutError, ValueError) as error:
        logger.warning("Turnstile not reached (%s): the visitor is let in", type(error).__name__)
        return True
    if found.get("success") is not True:
        logger.warning("Turnstile refused a token: %s", found.get("error-codes"))
        return False
    if not host or found.get("hostname") != host:  # solved on another site that shows the widget
        logger.warning("Turnstile token of another site: %r", str(found.get("hostname"))[:MAX_WHY])
        return False
    return True
