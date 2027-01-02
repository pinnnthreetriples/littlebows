"""Telegram Mini App `initData`: the signed string the page sends as proof of who is playing.

https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app"""

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

MAX_AGE_SECONDS = 24 * 3600
FUTURE_SKEW_SECONDS = 300


class InitDataError(Exception):
    """The initData is missing, forged, expired or has no user."""


class BadSignature(InitDataError):
    """Whoever sent it changed or made it up: Telegram, or the bot, did not sign it."""


@dataclass(frozen=True)
class WebUser:
    id: int
    first_name: str
    username: str | None
    language_code: str | None
    start_param: str | None = None
    auth_date: int = 0


def _signature(fields: dict[str, str], bot_token: str) -> str:
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    check = "\n".join(f"{key}={fields[key]}" for key in sorted(fields))
    return hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()


def _user(raw: str | None, start_param: str | None = None, auth_date: int = 0) -> WebUser:
    try:
        data = json.loads(raw or "")
        return WebUser(
            id=int(data["id"]),
            first_name=str(data.get("first_name") or "")[:128],
            username=data.get("username") or None,
            language_code=data.get("language_code") or None,
            start_param=start_param or None,
            auth_date=auth_date,
        )
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise InitDataError("no user in initData") from error


def validate_init_data(
    init_data: str, bot_token: str, now: float | None = None, max_age: int = MAX_AGE_SECONDS
) -> WebUser:
    """The user the initData was signed for. Raises InitDataError otherwise."""
    pairs = parse_qsl(init_data, keep_blank_values=True)
    fields = dict(pairs)
    if not init_data or len(fields) != len(pairs):
        raise InitDataError("empty or repeated fields")
    sent = fields.pop("hash", "")
    if not init_data.isascii() or not sent.isascii():  # Telegram's is; compare_digest would raise
        raise InitDataError("bad characters")
    if not sent or not hmac.compare_digest(sent, _signature(fields, bot_token)):
        raise BadSignature("bad signature")
    try:
        auth_ts = int(fields["auth_date"])
        age = (time.time() if now is None else now) - auth_ts
    except (KeyError, ValueError) as error:
        raise InitDataError("no auth_date") from error
    if age > max_age or age < -FUTURE_SKEW_SECONDS:
        raise InitDataError("expired")
    return _user(fields.get("user"), fields.get("start_param"), auth_ts)
