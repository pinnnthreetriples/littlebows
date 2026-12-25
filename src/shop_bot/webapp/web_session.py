"""Signing in to the games page from the web chat, without Telegram's initData.

The web chat's Mini App buttons (webchat/routes.py) open the games page with a session token in
the fragment; the page keeps it and sends it as `Authorization: dcs <session>`, which the API
accepts like the Mini App's initData. The token is `web.<user id>.<expires>.<nonce>.<version>.
<signature>`, signed with a key derived from the bot token: `version` is the web version's
`version` of the account, so «Выйти на всех устройствах» ends it, and it never has an admin's
rights (middleware.py): those come only with Telegram's initData."""

import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass

from shop_bot.webapp.auth import BadSignature, InitDataError

WEB = "web"
SESSION_SECONDS = 7 * 24 * 3600
SESSION_FRAGMENT = "dc"  # the names the games page already reads (services/session.ts)
SCHEME = "dcs "
# The key's salt as it has always been: a new one would end the sessions open tabs keep.
SALT = b"discord-web-login:"


@dataclass(frozen=True)
class Claims:
    user_id: int
    expires: int
    nonce: str
    version: int  # the account's web version when the session was given


def _sign(bot_token: str, body: str) -> str:
    key = hashlib.sha256(SALT + bot_token.encode()).digest()
    return hmac.new(key, body.encode(), hashlib.sha256).hexdigest()


def issue(
    bot_token: str, user_id: int, seconds: int, version: int, now: float | None = None
) -> str:
    expires = int((time.time() if now is None else now) + seconds)
    body = f"{WEB}.{user_id}.{expires}.{secrets.token_urlsafe(9)}.{version}"
    return f"{body}.{_sign(bot_token, body)}"


def verify(bot_token: str, token: str, now: float | None = None) -> Claims:
    """The claims of a genuine, unexpired session. Raises InitDataError otherwise."""
    body, _, sent = token.rpartition(".")
    if not token.isascii():  # no genuine token; compare_digest and encode raise on such text
        raise InitDataError("bad characters")
    if not body or not hmac.compare_digest(sent, _sign(bot_token, body)):
        raise BadSignature("bad signature")
    parts = body.split(".")
    if len(parts) != 5 or parts[0] != WEB:
        raise InitDataError("wrong token")
    try:
        user_id, expires, version = int(parts[1]), int(parts[2]), int(parts[4])
    except ValueError as error:
        raise InitDataError("bad claims") from error
    if (time.time() if now is None else now) > expires:
        raise InitDataError("expired")
    return Claims(user_id, expires, parts[3], version)
