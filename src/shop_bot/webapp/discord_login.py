"""Signing in to the games page from Discord, without Telegram's initData.

The Discord bot knows who pressed «Играть», so it hands that user a link signed with a key derived
from the bot token. The link works once and for a few minutes; opening it trades it for a session
token the page keeps and sends as `Authorization: dcs <session>`, which the API accepts like the
Mini App's initData. Both tokens are `<kind>.<user id>.<expires>.<nonce>.<signature>`; the kind is
signed, so a link cannot be used as a session.

The web chat's Mini App buttons (webchat/routes.py) open the games the same way with a session of
its own kind, `WEB`: it also carries the web version's `version` of the account, so «Выйти на всех
устройствах» ends it, and it never has an admin's rights (middleware.py): those come only with
Telegram's initData."""

import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass
from urllib.parse import urlencode

from shop_bot.webapp.auth import InitDataError

LINK = "link"
SESSION = "session"
WEB = "web"
LINK_SECONDS = 300
SESSION_SECONDS = 7 * 24 * 3600
LOGIN_PATH = "/auth/discord"
LINK_PARAM = "t"
SESSION_FRAGMENT = "dc"
SCHEME = "dcs "


@dataclass(frozen=True)
class Claims:
    user_id: int
    expires: int
    nonce: str
    version: int | None = None  # a WEB session's: the account's web version when it was given


def _sign(bot_token: str, body: str) -> str:
    key = hashlib.sha256(b"discord-web-login:" + bot_token.encode()).digest()
    return hmac.new(key, body.encode(), hashlib.sha256).hexdigest()


def issue(
    bot_token: str,
    kind: str,
    user_id: int,
    seconds: int,
    now: float | None = None,
    version: int | None = None,
) -> str:
    """A token; a WEB session takes the account's web `version` as its last claim."""
    expires = int((time.time() if now is None else now) + seconds)
    body = f"{kind}.{user_id}.{expires}.{secrets.token_urlsafe(9)}"
    if kind == WEB:
        body += f".{version or 0}"
    return f"{body}.{_sign(bot_token, body)}"


def verify(bot_token: str, kind: str, token: str, now: float | None = None) -> Claims:
    """The claims of a genuine, unexpired token of this kind. Raises InitDataError otherwise."""
    body, _, sent = token.rpartition(".")
    if not body or not hmac.compare_digest(sent, _sign(bot_token, body)):
        raise InitDataError("bad signature")
    parts = body.split(".")
    if len(parts) != (5 if kind == WEB else 4) or parts[0] != kind:
        raise InitDataError("wrong token")
    try:
        user_id, expires = int(parts[1]), int(parts[2])
        version = int(parts[4]) if kind == WEB else None
    except ValueError as error:
        raise InitDataError("bad claims") from error
    if (time.time() if now is None else now) > expires:
        raise InitDataError("expired")
    return Claims(user_id, expires, parts[3], version)


def login_url(webapp_url: str, bot_token: str, user_id: int) -> str:
    """The one-time link the Discord «Играть» button opens."""
    query = urlencode({LINK_PARAM: issue(bot_token, LINK, user_id, LINK_SECONDS)})
    return f"{webapp_url.rstrip('/')}{LOGIN_PATH}?{query}"


class UsedLinks:
    """The links already opened; a link is remembered until it would have expired anyway."""

    def __init__(self) -> None:
        self._seen: dict[str, int] = {}

    def take(self, claims: Claims, now: float | None = None) -> bool:
        """True the first time a link is taken, False for a replay."""
        moment = time.time() if now is None else now
        self._seen = {nonce: until for nonce, until in self._seen.items() if until >= moment}
        if claims.nonce in self._seen:
            return False
        self._seen[claims.nonce] = claims.expires
        return True
