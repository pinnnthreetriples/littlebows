"""Short-lived signed addresses for what a browser fetches without our headers (a module import,
a `<video>`): `<user>.<until>.<hmac>`, keyed by the bot token and the purpose, so an address of one
kind never opens another. Who it names is checked again when it is used."""

import hashlib
import hmac
import time

DIGITS = 18  # no user id or time of ours is longer; int() raises on more than 4300 digits


def _signature(purpose: bytes, token: str, user_id: int, until: int) -> str:
    key = hashlib.sha256(purpose + token.encode()).digest()
    return hmac.new(key, f"{user_id}.{until}".encode(), hashlib.sha256).hexdigest()


def sign(purpose: bytes, token: str, user_id: int, ttl: int, now: float | None = None) -> str:
    until = int(time.time() if now is None else now) + ttl
    return f"{user_id}.{until}.{_signature(purpose, token, user_id, until)}"


def verify(purpose: bytes, token: str, signed: str) -> int | None:
    """The user the address was signed for, if it is genuine and still valid."""
    parts = signed.split(".")
    if not signed.isascii() or len(parts) != 3:  # compare_digest raises on other letters
        return None
    if not all(part.isdigit() and len(part) <= DIGITS for part in parts[:2]):
        return None
    user_id, until = int(parts[0]), int(parts[1])
    if until < time.time():
        return None
    if not hmac.compare_digest(parts[2], _signature(purpose, token, user_id, until)):
        return None
    return user_id
