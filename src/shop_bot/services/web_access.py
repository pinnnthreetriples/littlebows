"""The web version of the bot: who may open it and with what.

A Telegram user gets in two ways:

- a one-time link from the bot (`login_link`): it works once and for a few minutes;
- a code `XXXX-XXXX-XXXX` (`new_code`), kept by the user for a day when Telegram does not open:
  it works for CODE_SECONDS after it was given. Only its hash is stored; a new code replaces the
  old one.

Either gives a session (`session_for`): a signed token the page keeps and sends with every
request. It carries the account's `version`, so «Выйти на всех устройствах» (`log_out_all`)
ends every session at once, and the code with them."""

import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from shop_bot.repos.uow import Uow

ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L: a code is read aloud and retyped
GROUPS, GROUP = 3, 4
LINK_SECONDS = 600
CODE_SECONDS = 24 * 3600
SESSION_SECONDS = 90 * 24 * 3600
LINK, SESSION = "wl", "ws"
PATH = "/w/"
LINK_PARAM = "login"


class BadToken(Exception):
    """A token that is forged, expired, of another kind or of an old version."""


@dataclass(frozen=True)
class Claims:
    user_id: int
    version: int
    expires: int
    nonce: str


def normalize(code: str) -> str:
    """What the user typed, as the code is hashed: capitals, without dashes or spaces."""
    return "".join(ch for ch in code.upper() if ch.isascii() and ch.isalnum())


def code_hash(code: str) -> str:
    return hashlib.sha256(normalize(code).encode()).hexdigest()


def _fresh_code() -> str:
    chars = "".join(secrets.choice(ALPHABET) for _ in range(GROUPS * GROUP))
    return "-".join(chars[i : i + GROUP] for i in range(0, len(chars), GROUP))


async def new_code(uow: Uow, user_id: int) -> str:
    """A new code for the account; the previous one stops working. Shown once, never stored."""
    access = await uow.web_chat.ensure(user_id)
    code = _fresh_code()
    access.code_hash, access.code_at = code_hash(code), _now()
    return code


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


async def user_of_code(uow: Uow, code: str, now: datetime | None = None) -> int | None:
    """The account of a code given less than CODE_SECONDS ago. A code without its time (given
    before codes had one) no longer works: the bot gives a new one."""
    plain = normalize(code)
    if len(plain) != GROUPS * GROUP:
        return None
    access = await uow.web_chat.by_code(code_hash(plain))
    if access is None or access.code_at is None:
        return None
    if (now or _now()) - access.code_at > timedelta(seconds=CODE_SECONDS):
        return None
    return access.user_id


async def log_out_all(uow: Uow, user_id: int) -> None:
    """Ends every session, the games' too (webapp/middleware.py), and the code."""
    access = await uow.web_chat.ensure(user_id)
    access.version += 1
    access.code_hash = access.code_at = None


def _key(bot_token: str) -> bytes:
    return hashlib.sha256(b"web-chat:" + bot_token.encode()).digest()


def sign(bot_token: str, body: str) -> str:
    return hmac.new(_key(bot_token), body.encode(), hashlib.sha256).hexdigest()


def issue(bot_token: str, kind: str, user_id: int, version: int, seconds: int) -> str:
    expires = int(time.time() + seconds)
    body = f"{kind}.{user_id}.{version}.{expires}.{secrets.token_urlsafe(9)}"
    return f"{body}.{sign(bot_token, body)}"


def verify(bot_token: str, kind: str, token: str, now: float | None = None) -> Claims:
    body, _, sent = token.rpartition(".")
    if not token.isascii():  # no genuine token; compare_digest and encode raise on such text
        raise BadToken("bad characters")
    if not body or not hmac.compare_digest(sent, sign(bot_token, body)):
        raise BadToken("bad signature")
    parts = body.split(".")
    if len(parts) != 5 or parts[0] != kind:
        raise BadToken("wrong token")
    try:
        user_id, version, expires = int(parts[1]), int(parts[2]), int(parts[3])
    except ValueError as error:
        raise BadToken("bad claims") from error
    if (time.time() if now is None else now) > expires:
        raise BadToken("expired")
    return Claims(user_id, version, expires, parts[4])


async def login_link(uow: Uow, bot_token: str, base_url: str, user_id: int) -> str:
    """The one-time address of the web version that signs this user in."""
    access = await uow.web_chat.ensure(user_id)
    token = issue(bot_token, LINK, user_id, access.version, LINK_SECONDS)
    return f"{page_url(base_url)}#{LINK_PARAM}={token}"


def page_url(base_url: str) -> str:
    return f"{base_url.rstrip('/')}{PATH}"


async def session_for(uow: Uow, bot_token: str, user_id: int) -> str:
    """A session for the account, written down as a login."""
    access = await uow.web_chat.ensure(user_id)
    await uow.web_chat.logged_in(access)
    return issue(bot_token, SESSION, user_id, access.version, SESSION_SECONDS)


async def current(uow: Uow, bot_token: str, kind: str, token: str) -> Claims:
    """The claims of a valid token whose version is the account's current one."""
    claims = verify(bot_token, kind, token)
    access = await uow.web_chat.access(claims.user_id)
    if access is None or access.version != claims.version:
        raise BadToken("signed out")
    return claims
