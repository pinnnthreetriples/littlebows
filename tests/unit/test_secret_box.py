"""Unit tests for services/secret_box.py (AES-256-GCM + HKDF-SHA256)."""

import base64

import pytest

from shop_bot.config import Settings
from shop_bot.services import secret_box
from shop_bot.services.secret_box import (
    DecryptError,
    SecretKeyMissing,
    decrypt,
    derive_key,
    encrypt,
)
from tests.handlers.harness import TEST_TOKEN


def _cfg(*, api_hash: str = "", box: str = "") -> Settings:
    return Settings(
        bot_token=TEST_TOKEN,
        tg_api_hash=api_hash,
        deleter_secret_key=box,
    )


def test_derive_key_prefers_secret_key_and_falls_back_to_api_hash() -> None:
    k_hash = derive_key(_cfg(api_hash="hash-one"))
    k_hash_again = derive_key(_cfg(api_hash="hash-one"))
    k_custom = derive_key(_cfg(api_hash="hash-one", box="custom-key"))
    assert len(k_hash) == 32
    assert k_hash == k_hash_again
    assert k_custom != k_hash

    ws = _cfg(api_hash="   ", box="   ")
    assert ws.deleter_secret_key is None
    with pytest.raises(SecretKeyMissing):
        derive_key(ws)


def test_encrypt_decrypt_roundtrip_and_random_nonce() -> None:
    key = derive_key(_cfg(box="my-secret"))
    t1 = encrypt("1BVtsOHIBu-session-value", key)
    t2 = encrypt("1BVtsOHIBu-session-value", key)
    assert t1.startswith(secret_box.VERSION)
    assert t1 != t2
    assert decrypt(t1, key) == "1BVtsOHIBu-session-value"
    assert decrypt(t2, key) == "1BVtsOHIBu-session-value"
    assert decrypt(encrypt("привет мир", key), key) == "привет мир"


def test_decrypt_rejects_wrong_key_tampering_and_bad_tokens() -> None:
    key1 = derive_key(_cfg(box="key-1"))
    key2 = derive_key(_cfg(box="key-2"))
    token = encrypt("secret-session", key1)

    with pytest.raises(DecryptError):
        decrypt(token, key2)

    raw = bytearray(base64.urlsafe_b64decode(token.removeprefix("v1:").encode("ascii")))
    raw[-1] ^= 0xFF
    tampered = "v1:" + base64.urlsafe_b64encode(bytes(raw)).decode("ascii")
    with pytest.raises(DecryptError):
        decrypt(tampered, key1)

    too_short = "v1:" + base64.urlsafe_b64encode(b"x" * 10).decode("ascii")
    non_urlsafe = [
        "v1:" + base64.b64encode(bytes(range(32))).decode("ascii"),
        "v1:ab+cd===",
        "v1:ab/cd===",
    ]
    for bad in ("", "v2:abcd", "v1:", "v1:!!!bad!!!", "v1:привет", too_short, *non_urlsafe):
        with pytest.raises(DecryptError):
            decrypt(bad, key1)
