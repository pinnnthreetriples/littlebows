"""Authenticated encryption (AES-256-GCM + HKDF-SHA256) for secrets stored in the database."""

import base64
import binascii
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from shop_bot.config import Settings

VERSION = "v1:"
NONCE_SIZE = 12
TAG_SIZE = 16
SALT = b"littlebows-secret-box-v1"
INFO = b"deleter_session"
AAD = b"littlebows:deleter_session:v1"


class SecretKeyMissing(RuntimeError):
    """Neither DELETER_SECRET_KEY nor TG_API_HASH is configured."""


class DecryptError(ValueError):
    """Encrypted value is malformed, wrong version, or encrypted under another key."""


def derive_key(config: Settings) -> bytes:
    """Derives a 32-byte AES key from DELETER_SECRET_KEY, falling back to TG_API_HASH."""
    raw = ""
    if config.deleter_secret_key is not None:
        raw = config.deleter_secret_key.get_secret_value()
    if not raw and config.tg_api_hash is not None:
        raw = config.tg_api_hash.get_secret_value()
    if not raw:
        raise SecretKeyMissing("DELETER_SECRET_KEY or TG_API_HASH is required")
    hkdf = HKDF(algorithm=hashes.SHA256(), length=32, salt=SALT, info=INFO)
    return hkdf.derive(raw.encode("utf-8"))


def encrypt(plaintext: str, key: bytes) -> str:
    """Encrypts `plaintext` with AES-256-GCM and encodes as `v1:<urlsafe-b64>`."""
    nonce = os.urandom(NONCE_SIZE)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext.encode("utf-8"), AAD)
    encoded = base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")
    return f"{VERSION}{encoded}"


def decrypt(token: str, key: bytes) -> str:
    """Decrypts a `v1:` token produced by `encrypt`; raises `DecryptError` on any failure."""
    if not isinstance(token, str) or not token.startswith(VERSION):
        raise DecryptError("unsupported token version")
    payload = token[len(VERSION) :]
    if not payload or not payload.isascii() or "+" in payload or "/" in payload:
        raise DecryptError("invalid token encoding")
    try:
        standard = payload.replace("-", "+").replace("_", "/")
        raw = base64.b64decode(standard.encode("ascii"), validate=True)
    except (binascii.Error, ValueError) as err:
        raise DecryptError("invalid base64 payload") from err
    if len(raw) < NONCE_SIZE + TAG_SIZE:
        raise DecryptError("token too short")
    nonce, ciphertext = raw[:NONCE_SIZE], raw[NONCE_SIZE:]
    try:
        plain = AESGCM(key).decrypt(nonce, ciphertext, AAD)
        return plain.decode("utf-8")
    except (InvalidTag, ValueError, UnicodeDecodeError) as err:
        raise DecryptError("decryption failed") from err
