import json
import re
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

MYMEMORY_PUBLIC = "https://api.mymemory.translated.net/"
LOOPBACK = re.compile(r"http://(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}")


@dataclass
class AdminCache:
    """The admins added in the bot (table `admins`), remembered between requests
    (services/admins.py). `generation` moves on every change, so a read that started before a
    change cannot store its stale answer."""

    ids: frozenset[int] | None = None
    generation: int = 0


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    bot_token: SecretStr
    # The owner's Telegram IDs, in the order written: the FIRST one is the main admin, the only
    # one who adds and removes the other admins in the bot (services/admins.py).
    admin_ids: Annotated[tuple[int, ...], NoDecode] = Field(default=())
    admin_chat_id: int | None = None
    database_url: str = "sqlite+aiosqlite:///data/bot.db"
    timezone: str = "Europe/Moscow"

    cryptobot_token: SecretStr | None = None
    cryptobot_api_base: str = ""

    stars_bot_token: SecretStr | None = None

    # The Telegram Bot API server on this machine (services/bot_api.py), e.g. http://127.0.0.1:8088:
    # the main bot downloads files up to 2 GB through it instead of 20 MB. Empty: the public Bot API,
    # exactly as before. Only a loopback address is accepted, so the token never travels a network.
    bot_api_url: str = ""

    # MTProto user account for deleting old (>48 h) posts from the main video channel
    # (services/channel_deleter.py). TG_API_ID / TG_API_HASH are shared with deploy/bot-api/.
    # Empty TG_USER_SESSION turns channel deletion off unless connected in the Mini App.
    tg_api_id: int | None = None
    tg_api_hash: SecretStr | None = None
    tg_user_session: SecretStr | None = None
    # Key used to encrypt the MTProto session stored in DB (services/secret_box.py).
    # Falls back to TG_API_HASH when empty.
    deleter_secret_key: SecretStr | None = None

    # «Я не робот» of the web chat's sign-in (Cloudflare Turnstile, webchat/human.py): the
    # widget's public key and its secret. Either empty: the check is off.
    turnstile_site_key: str = ""
    turnstile_secret: SecretStr | None = None

    # Games Mini App: the public https address of the page (empty: the games are off) and where
    # the local web server listens. The Cloudflare tunnel `littlebows` on the VPS forwards
    # games.noxxshop.com to this port.
    webapp_url: str = "https://games.noxxshop.com"
    webapp_host: str = "127.0.0.1"
    webapp_port: int = 8081
    # The web version of the bot (webchat/) as people open it: the shop's own domain, which the
    # same tunnel forwards to the same server (Cloudflare shows /w/ at its root). Its sign-in
    # links lead there; empty: to webapp_url's /w/.
    site_url: str = "https://noxxshop.com"
    # The blurred pieces of the videos the game shows before a video is opened (services/peek).
    peeks_dir: Path = Path("data/peeks")
    video_delivery_workers: int = Field(default=8, ge=1, le=32)

    # Every Russian text the owner saves is translated into the other languages in the background
    # through MyMemory (free). An email raises its daily limit from 5 000 to 50 000 characters.
    # AUTO_TRANSLATE=0 turns it off; an empty MYMEMORY_API_BASE means the public endpoint.
    auto_translate: bool = True
    mymemory_email: str | None = None
    mymemory_api_base: str = MYMEMORY_PUBLIC

    # Error reports (Sentry, shop_bot/sentry.py). SENTRY_DSN: the bot's project; empty means nothing is sent.
    # SENTRY_GAME_DSN: the game's project, the only one the page's reports are forwarded to (webapp/tunnel.py);
    # empty means the tunnel refuses everything. The environment names where the reports come from.
    sentry_dsn: str = ""
    sentry_game_dsn: str = ""
    sentry_environment: str = "production"
    # The secret that turns a Telegram ID into an anonymous one for Sentry and analytics (shop_bot/anon.py):
    # HMAC-SHA256, so nobody without it can tell who it was. Empty: no user is attached to any report.
    analytics_salt: SecretStr | None = None
    # Product analytics (PostHog, shop_bot/analytics.py): the project's key (phc_…); empty means nothing is sent.
    # EU host: the data stays in Germany.
    posthog_key: str = ""
    posthog_host: str = "https://eu.i.posthog.com"

    @field_validator("admin_ids", mode="before")
    @classmethod
    def _split_ids(cls, value: object) -> object:
        if isinstance(value, str) and value.strip().startswith("["):
            value = json.loads(value)
        elif isinstance(value, str):
            value = [int(part) for part in value.replace(" ", "").split(",") if part]
        if isinstance(value, set | frozenset):
            value = sorted(value)
        if isinstance(value, list | tuple):
            return tuple(dict.fromkeys(value))  # no repeats, the order kept
        return value

    @field_validator(
        "admin_chat_id",
        "cryptobot_token",
        "stars_bot_token",
        "turnstile_secret",
        "analytics_salt",
        "tg_api_id",
        "tg_api_hash",
        "tg_user_session",
        "deleter_secret_key",
        mode="before",
    )
    @classmethod
    def _empty_is_unset(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("bot_api_url")
    @classmethod
    def _local_bot_api_only(cls, value: str) -> str:
        value = value.strip().rstrip("/")
        if value and not LOOPBACK.match(value):
            raise ValueError("BOT_API_URL: only http://127.0.0.1:<port> or http://localhost:<port>")
        return value

    @field_validator("mymemory_api_base", mode="before")
    @classmethod
    def _empty_is_public(cls, value: object) -> object:
        return value or MYMEMORY_PUBLIC

    @property
    def main_admin_id(self) -> int | None:
        return self.admin_ids[0] if self.admin_ids else None

    @cached_property
    def admin_cache(self) -> AdminCache:
        return AdminCache()

    @cached_property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)
