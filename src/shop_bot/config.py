from functools import cached_property
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    bot_token: SecretStr
    admin_ids: Annotated[frozenset[int], NoDecode] = Field(default=frozenset())
    admin_chat_id: int | None = None
    database_url: str = "sqlite+aiosqlite:///data/bot.db"
    timezone: str = "Europe/Moscow"
    seed_demo: bool = False

    cryptobot_token: SecretStr | None = None
    cryptobot_api_base: str = ""

    stars_bot_token: SecretStr | None = None

    # Games Mini App: the public https address of the page (empty: the games are off) and where
    # the local web server listens. The Cloudflare tunnel `littlebows` on the VPS forwards
    # games.noxxshop.com to this port.
    webapp_url: str = "https://games.noxxshop.com"
    webapp_host: str = "127.0.0.1"
    webapp_port: int = 8081

    # Optional: MyMemory raises its free daily limit from 5 000 to 50 000 characters.
    mymemory_email: str | None = None
    mymemory_api_base: str = ""  # empty: products are not translated automatically

    # Channel copier: my.telegram.org credentials; without them the copier reports "unavailable".
    tg_api_id: int | None = None
    tg_api_hash: SecretStr | None = None
    tg_session_path: str = "data/copier.session"
    # Optional override of the copier account's @username shown to users (else read via get_me).
    copier_account_username: str | None = None

    @field_validator("admin_ids", mode="before")
    @classmethod
    def _split_ids(cls, value: object) -> object:
        if isinstance(value, str):
            return frozenset(int(part) for part in value.replace(" ", "").split(",") if part)
        return value

    @field_validator(
        "admin_chat_id",
        "cryptobot_token",
        "stars_bot_token",
        "tg_api_id",
        "tg_api_hash",
        "copier_account_username",
        mode="before",
    )
    @classmethod
    def _empty_is_unset(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def copier_configured(self) -> bool:
        return self.tg_api_id is not None and self.tg_api_hash is not None

    @cached_property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)
