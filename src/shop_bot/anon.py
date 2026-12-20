"""The anonymous ID of a Telegram user for the reports that leave the server (Sentry, analytics).

HMAC-SHA256 with the server's secret ANALYTICS_SALT: the same user always gets the same ID, so a report
can say «one player, ten times», but without the secret nobody can tell which Telegram account it was
(a bare hash of an ID could be reversed by trying all IDs). No secret, no ID: nothing is attached."""

import hashlib
import hmac

from pydantic import SecretStr

# 128 bits: unique among any number of players, half the length of the full digest
LENGTH = 32


def anon_id(salt: SecretStr | None, user_id: int) -> str | None:
    if salt is None or not salt.get_secret_value():
        return None
    key = salt.get_secret_value().encode()
    return hmac.new(key, str(user_id).encode(), hashlib.sha256).hexdigest()[:LENGTH]
